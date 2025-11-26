'use strict';
const dgram = require('dgram');
const Buffer = require('buffer').Buffer;
const urlParse = require('url').parse;
const crypto = require('crypto');
const torrentParser = require('./torrent-parser');
const util = require('./util');

module.exports.getPeers = (torrent, callback) => {
  const socket = dgram.createSocket('udp4');
  
  // Parse announce URL properly
  const announceUrl = torrent.announce.toString('utf8');
  const url = urlParse(announceUrl);
  
  // Validate URL has required parts
  if (!url.hostname || !url.port) {
    console.error('Invalid tracker URL:', announceUrl);
    socket.close();
    return;
  }

  console.log('Connecting to tracker:', url.hostname + ':' + url.port);

  // Send connect request
  udpSend(socket, buildConnReq(), url);

  socket.on('message', response => {
    if (respType(response) === 'connect') {
      const connResp = parseConnResp(response);
      console.log('Connected to tracker, requesting peers...');
      const announceReq = buildAnnounceReq(connResp.connectionId, torrent);
      udpSend(socket, announceReq, url);
    } else if (respType(response) === 'announce') {
      const announceResp = parseAnnounceResp(response);
      console.log('Received', announceResp.peers.length, 'peers');
      callback(announceResp.peers);
      socket.close();
    }
  });

  socket.on('error', (err) => {
    console.error('Tracker error:', err.message);
    socket.close();
  });
};

function udpSend(socket, message, url, callback=()=>{}) {
  socket.send(message, 0, message.length, url.port, url.hostname, callback);
}

function respType(resp) {
  const action = resp.readUInt32BE(0);
  if (action === 0) return 'connect';
  if (action === 1) return 'announce';
}

function buildConnReq() {
  const buf = Buffer.alloc(16);

  // Magic connection id
  buf.writeUInt32BE(0x417, 0);
  buf.writeUInt32BE(0x27101980, 4);
  
  // Action (0 = connect)
  buf.writeUInt32BE(0, 8);
  
  // Transaction id
  crypto.randomBytes(4).copy(buf, 12);

  return buf;
}

function parseConnResp(resp) {
  return {
    action: resp.readUInt32BE(0),
    transactionId: resp.readUInt32BE(4),
    connectionId: resp.slice(8)
  };
}

function buildAnnounceReq(connId, torrent, port=6881) {
  const buf = Buffer.allocUnsafe(98);

  // Connection id
  connId.copy(buf, 0);
  
  // Action (1 = announce)
  buf.writeUInt32BE(1, 8);
  
  // Transaction id
  crypto.randomBytes(4).copy(buf, 12);
  
  // Info hash
  torrentParser.infoHash(torrent).copy(buf, 16);
  
  // Peer id
  util.genId().copy(buf, 36);
  
  // Downloaded
  Buffer.alloc(8).copy(buf, 56);
  
  // Left
  torrentParser.size(torrent).copy(buf, 64);
  
  // Uploaded
  Buffer.alloc(8).copy(buf, 72);
  
  // Event (0 = none)
  buf.writeUInt32BE(0, 80);
  
  // IP address (0 = default)
  buf.writeUInt32BE(0, 84);
  
  // Key
  crypto.randomBytes(4).copy(buf, 88);
  
  // Num want (-1 = default)
  buf.writeInt32BE(-1, 92);
  
  // Port
  buf.writeUInt16BE(port, 96);

  return buf;
}

function parseAnnounceResp(resp) {
  function group(iterable, groupSize) {
    let groups = [];
    for (let i = 0; i < iterable.length; i += groupSize) {
      groups.push(iterable.slice(i, i + groupSize));
    }
    return groups;
  }

  return {
    action: resp.readUInt32BE(0),
    transactionId: resp.readUInt32BE(4),
    leechers: resp.readUInt32BE(8),
    seeders: resp.readUInt32BE(12),
    peers: group(resp.slice(20), 6).map(address => {
      return {
        ip: address.slice(0, 4).join('.'),
        port: address.readUInt16BE(4)
      };
    })
  };
}
