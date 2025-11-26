'use strict';
const Buffer = require('buffer').Buffer;
const torrentParser = require('./torrent-parser');
const util = require('./util');


// Build handshake message - first message to peer
// Format: <pstrlen><pstr><reserved><info_hash><peer_id>
module.exports.buildHandshake = (torrent) => {
  const buf = Buffer.alloc(68);
  
  // pstrlen (protocol string length = 19)
  buf.writeUInt8(19, 0);
  
  // pstr (protocol string)
  buf.write('BitTorrent protocol', 1);
  
  // reserved bytes (8 zeros)
  buf.writeUInt32BE(0, 20);
  buf.writeUInt32BE(0, 24);
  
  // info hash
  torrentParser.infoHash(torrent).copy(buf, 28);
  
  // peer id
  util.genId().copy(buf, 48);

  return buf;
};

// Parse handshake response
module.exports.parseHandshake = (msg) => {
  return {
    pstrlen: msg.readUInt8(0),
    pstr: msg.toString('utf8', 1, 20),
    infoHash: msg.slice(28, 48),
    peerId: msg.slice(48, 68)
  };
};

// Build keep-alive message (length = 0)
module.exports.buildKeepAlive = () => Buffer.alloc(4);

// Build choke message
module.exports.buildChoke = () => {
  const buf = Buffer.alloc(5);
  buf.writeUInt32BE(1, 0); // length
  buf.writeUInt8(0, 4); // id
  return buf;
};

// Build unchoke message
module.exports.buildUnchoke = () => {
  const buf = Buffer.alloc(5);
  buf.writeUInt32BE(1, 0);
  buf.writeUInt8(1, 4);
  return buf;
};

// Build interested message - tells peer we want their data
module.exports.buildInterested = () => {
  const buf = Buffer.alloc(5);
  buf.writeUInt32BE(1, 0);
  buf.writeUInt8(2, 4);
  return buf;
};

// Build not interested message
module.exports.buildNotInterested = () => {
  const buf = Buffer.alloc(5);
  buf.writeUInt32BE(1, 0);
  buf.writeUInt8(3, 4);
  return buf;
};

// Build request message - request a piece/block
module.exports.buildRequest = (payload) => {
  const buf = Buffer.alloc(17);
  buf.writeUInt32BE(13, 0); // length
  buf.writeUInt8(6, 4); // id
  buf.writeUInt32BE(payload.index, 5);
  buf.writeUInt32BE(payload.begin, 9);
  buf.writeUInt32BE(payload.length, 13);
  return buf;
};

// Parse message into parts
module.exports.parse = (msg) => {
  const id = msg.length > 4 ? msg.readInt8(4) : null;
  let payload = msg.length > 5 ? msg.slice(5) : null;
  
  if (id === 6 || id === 7 || id === 8) {
    const rest = payload.slice(8);
    payload = {
      index: payload.readInt32BE(0),
      begin: payload.readInt32BE(4)
    };
    payload[id === 7 ? 'block' : 'length'] = rest;
  }

  return {
    size: msg.readInt32BE(0),
    id: id,
    payload: payload
  };
};
