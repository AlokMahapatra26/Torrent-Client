'use strict';
const fs = require('fs');
const net = require('net');
const path = require('path');
const Buffer = require('buffer').Buffer;
const tracker = require('./tracker');
const message = require('./message');
const Pieces = require('./Pieces');
const Queue = require('./Queue');

let progressCallback = null;
let downloadedBytes = 0;
let uploadedBytes = 0;
let totalSize = 0;
let startTime = Date.now();
let lastUpdateTime = Date.now();
let lastDownloadedBytes = 0;
let lastUploadedBytes = 0;
let activePeers = new Map();
let totalPeers = 0;
let piecesCompleted = 0;
let totalPieces = 0;
let currentPiece = 0;
let currentBlock = 0;
let activeConnections = [];
let isCancelled = false;
let fileHandle = null;
let hasError = false;
let errorTimeout = null;

// Speed limiting
let lastDownloadTime = Date.now();
let lastUploadTime = Date.now();
let downloadTokens = 0;
let uploadTokens = 0;

global.speedLimits = global.speedLimits || { download: 0, upload: 0 }; // 0 = unlimited

module.exports = (torrent, outputPath, callback) => {
  progressCallback = callback;
  downloadedBytes = 0;
  uploadedBytes = 0;
  startTime = Date.now();
  lastUpdateTime = Date.now();
  lastDownloadedBytes = 0;
  lastUploadedBytes = 0;
  activePeers.clear();
  piecesCompleted = 0;
  activeConnections = [];
  isCancelled = false;
  fileHandle = null;
  hasError = false;
  
  if (errorTimeout) clearTimeout(errorTimeout);
  
  totalSize = torrent.info.files ?
    torrent.info.files.map(f => f.length).reduce((a, b) => a + b) :
    torrent.info.length;
  
  totalPieces = torrent.info.pieces.length / 20;
  
  tracker.getPeers(torrent, peers => {
    if (isCancelled) return;
    
    if (!peers || peers.length === 0) {
      console.log('No peers found!');
      setError('No peers available');
      return;
    }

    totalPeers = peers.length;
    console.log('Starting download from', peers.length, 'peers');
    
    const pieces = new Pieces(torrent);
    
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    
    fileHandle = fs.openSync(outputPath, 'w');
    
    // Connect to more peers for better speed
    peers.slice(0, 30).forEach(peer => {
      if (!isCancelled) {
        download(peer, torrent, pieces, fileHandle, outputPath);
      }
    });
    
    updateProgress();
    startErrorDetection();
  });
  
  return () => {
    console.log('Cancelling download...');
    isCancelled = true;
    
    if (errorTimeout) clearTimeout(errorTimeout);
    
    activeConnections.forEach(socket => {
      try {
        socket.destroy();
      } catch (e) {}
    });
    activeConnections = [];
    
    if (fileHandle) {
      try {
        fs.closeSync(fileHandle);
      } catch (e) {}
    }
    
    if (progressCallback) {
      progressCallback({
        downloaded: downloadedBytes,
        uploaded: uploadedBytes,
        totalSize: totalSize,
        downloadSpeed: 0,
        uploadSpeed: 0,
        percentage: (downloadedBytes / totalSize) * 100,
        complete: false,
        cancelled: true,
        error: false,
        peers: { active: 0, total: totalPeers },
        pieces: { completed: piecesCompleted, total: totalPieces, current: currentPiece },
        currentBlock: currentBlock,
        elapsedTime: Math.floor((Date.now() - startTime) / 1000),
        eta: 0
      });
    }
    
    console.log('Download cancelled');
  };
};

function startErrorDetection() {
  let lastBytes = downloadedBytes;
  let stuckCount = 0;
  
  const checkInterval = setInterval(() => {
    if (isCancelled || hasError) {
      clearInterval(checkInterval);
      return;
    }
    
    // Check if download is stuck
    if (downloadedBytes === lastBytes && activePeers.size === 0 && downloadedBytes < totalSize) {
      stuckCount++;
      if (stuckCount > 6) { // Stuck for 30 seconds
        console.log('Download appears stuck, cancelling...');
        setError('Download stuck - no active peers');
        clearInterval(checkInterval);
      }
    } else {
      stuckCount = 0;
    }
    
    lastBytes = downloadedBytes;
  }, 5000);
}

function setError(errorMsg) {
  hasError = true;
  console.error('Error:', errorMsg);
  
  activeConnections.forEach(socket => {
    try {
      socket.destroy();
    } catch (e) {}
  });
  activeConnections = [];
  
  if (fileHandle) {
    try {
      fs.closeSync(fileHandle);
    } catch (e) {}
  }
  
  if (progressCallback) {
    progressCallback({
      downloaded: downloadedBytes,
      uploaded: uploadedBytes,
      totalSize: totalSize,
      downloadSpeed: 0,
      uploadSpeed: 0,
      percentage: (downloadedBytes / totalSize) * 100,
      complete: false,
      cancelled: false,
      error: true,
      errorMessage: errorMsg,
      peers: { active: 0, total: totalPeers },
      pieces: { completed: piecesCompleted, total: totalPieces, current: currentPiece },
      currentBlock: currentBlock,
      elapsedTime: Math.floor((Date.now() - startTime) / 1000),
      eta: 0
    });
  }
}

function updateProgress() {
  if (!progressCallback) return;
  
  const now = Date.now();
  const timeDiff = (now - lastUpdateTime) / 1000;
  const bytesDiff = downloadedBytes - lastDownloadedBytes;
  const uploadDiff = uploadedBytes - lastUploadedBytes;
  
  const downloadSpeed = timeDiff > 0 ? bytesDiff / timeDiff : 0;
  const uploadSpeed = timeDiff > 0 ? uploadDiff / timeDiff : 0;
  const percentage = totalSize > 0 ? (downloadedBytes / totalSize) * 100 : 0;
  const elapsedTime = Math.floor((now - startTime) / 1000);
  const eta = downloadSpeed > 0 ? Math.floor((totalSize - downloadedBytes) / downloadSpeed) : 0;
  
  progressCallback({
    downloaded: downloadedBytes,
    uploaded: uploadedBytes,
    totalSize: totalSize,
    downloadSpeed: downloadSpeed,
    uploadSpeed: uploadSpeed,
    percentage: percentage,
    complete: false,
    cancelled: false,
    error: false,
    peers: {
      active: activePeers.size,
      total: totalPeers
    },
    pieces: {
      completed: piecesCompleted,
      total: totalPieces,
      current: currentPiece
    },
    currentBlock: currentBlock,
    elapsedTime: elapsedTime,
    eta: eta
  });
  
  lastUpdateTime = now;
  lastDownloadedBytes = downloadedBytes;
  lastUploadedBytes = uploadedBytes;
}

function canDownload(bytes) {
  if (global.speedLimits.download === 0) return true;
  
  const now = Date.now();
  const timeDiff = (now - lastDownloadTime) / 1000;
  downloadTokens += global.speedLimits.download * timeDiff;
  downloadTokens = Math.min(downloadTokens, global.speedLimits.download * 2);
  lastDownloadTime = now;
  
  if (downloadTokens >= bytes) {
    downloadTokens -= bytes;
    return true;
  }
  return false;
}

function download(peer, torrent, pieces, file, outputPath) {
  if (isCancelled || hasError) return;
  
  const socket = new net.Socket();
  activeConnections.push(socket);
  
  const peerKey = `${peer.ip}:${peer.port}`;
  
  activePeers.set(peerKey, {
    ip: peer.ip,
    port: peer.port,
    status: 'connecting',
    downloaded: 0
  });
  updateProgress();
  
  socket.on('error', (err) => {
    console.log(`Peer ${peerKey} error:`, err.message);
    activePeers.delete(peerKey);
    updateProgress();
    activeConnections = activeConnections.filter(s => s !== socket);
  });
  
  socket.setTimeout(15000);
  socket.on('timeout', () => {
    console.log(`Peer ${peerKey} timeout`);
    activePeers.delete(peerKey);
    updateProgress();
    socket.end();
    activeConnections = activeConnections.filter(s => s !== socket);
  });
  
  socket.connect(peer.port, peer.ip, () => {
    if (isCancelled || hasError) {
      socket.destroy();
      return;
    }
    console.log(`Connected to peer ${peerKey}`);
    if (activePeers.has(peerKey)) {
      activePeers.get(peerKey).status = 'handshaking';
      updateProgress();
    }
    socket.write(message.buildHandshake(torrent));
  });

  const queue = new Queue(torrent);
  onWholeMsg(socket, msg => {
    if (!isCancelled && !hasError) {
      messageHandler(msg, socket, pieces, queue, torrent, file, peerKey);
    }
  });
}

function onWholeMsg(socket, callback) {
  let savedBuf = Buffer.alloc(0);
  let handshake = true;

  socket.on('data', recvBuf => {
    if (!canDownload(recvBuf.length)) {
      // Rate limit hit, delay processing
      setTimeout(() => {
        processData(recvBuf);
      }, 100);
      return;
    }
    processData(recvBuf);
  });
  
  function processData(recvBuf) {
    const msgLen = () => handshake ? savedBuf.readUInt8(0) + 49 : savedBuf.readInt32BE(0) + 4;
    savedBuf = Buffer.concat([savedBuf, recvBuf]);

    while (savedBuf.length >= 4 && savedBuf.length >= msgLen()) {
      callback(savedBuf.slice(0, msgLen()));
      savedBuf = savedBuf.slice(msgLen());
      handshake = false;
    }
  }
}

function messageHandler(msg, socket, pieces, queue, torrent, file, peerKey) {
  if (isHandshake(msg)) {
    console.log('Handshake successful:', peerKey);
    if (activePeers.has(peerKey)) {
      activePeers.get(peerKey).status = 'interested';
      updateProgress();
    }
    socket.write(message.buildInterested());
  } else {
    const m = message.parse(msg);

    if (m.id === 0) chokeHandler(socket, peerKey);
    if (m.id === 1) unchokeHandler(socket, pieces, queue, peerKey);
    if (m.id === 4) haveHandler(socket, pieces, queue, m.payload);
    if (m.id === 5) bitfieldHandler(socket, pieces, queue, m.payload);
    if (m.id === 7) pieceHandler(socket, pieces, queue, torrent, file, m.payload, peerKey);
  }
}

function isHandshake(msg) {
  return msg.length === msg.readUInt8(0) + 49 &&
         msg.toString('utf8', 1, 20) === 'BitTorrent protocol';
}

function chokeHandler(socket, peerKey) {
  console.log('Peer choked us:', peerKey);
  activePeers.delete(peerKey);
  updateProgress();
  socket.end();
}

function unchokeHandler(socket, pieces, queue, peerKey) {
  console.log('Peer unchoked us:', peerKey);
  if (activePeers.has(peerKey)) {
    activePeers.get(peerKey).status = 'downloading';
    updateProgress();
  }
  queue.choked = false;
  requestPiece(socket, pieces, queue);
}

function haveHandler(socket, pieces, queue, payload) {
  const pieceIndex = payload.readUInt32BE(0);
  queue.queue(pieceIndex);
  if (queue.length() === 1) requestPiece(socket, pieces, queue);
}

function bitfieldHandler(socket, pieces, queue, payload) {
  const queueEmpty = queue.length() === 0;
  payload.forEach((byte, i) => {
    for (let j = 0; j < 8; j++) {
      if (byte % 2) queue.queue(i * 8 + 7 - j);
      byte = Math.floor(byte / 2);
    }
  });
  if (queueEmpty) requestPiece(socket, pieces, queue);
}

function pieceHandler(socket, pieces, queue, torrent, file, pieceResp, peerKey) {
  pieces.addReceived(pieceResp);

  const offset = pieceResp.index * torrent.info['piece length'] + pieceResp.begin;
  fs.write(file, pieceResp.block, 0, pieceResp.block.length, offset, () => {});

  downloadedBytes += pieceResp.block.length;
  currentPiece = pieceResp.index;
  currentBlock = Math.floor(pieceResp.begin / 16384);
  
  if (activePeers.has(peerKey)) {
    activePeers.get(peerKey).downloaded += pieceResp.block.length;
  }
  
  const blocksInPiece = Math.ceil(torrent.info['piece length'] / 16384);
  if (currentBlock === blocksInPiece - 1) {
    piecesCompleted++;
  }
  
  updateProgress();

  if (pieces.isDone()) {
    console.log('✓ DOWNLOAD COMPLETE!');
    socket.end();
    try { fs.closeSync(file); } catch(e) {}
    
    if (progressCallback) {
      progressCallback({
        downloaded: totalSize,
        uploaded: uploadedBytes,
        totalSize: totalSize,
        downloadSpeed: 0,
        uploadSpeed: 0,
        percentage: 100,
        complete: true,
        cancelled: false,
        error: false,
        peers: { active: 0, total: totalPeers },
        pieces: { completed: totalPieces, total: totalPieces, current: totalPieces - 1 },
        currentBlock: 0,
        elapsedTime: Math.floor((Date.now() - startTime) / 1000),
        eta: 0
      });
    }
  } else {
    requestPiece(socket, pieces, queue);
  }
}

function requestPiece(socket, pieces, queue) {
  if (queue.choked) return null;

  while (queue.length()) {
    const pieceBlock = queue.deque();
    if (pieces.needed(pieceBlock)) {
      socket.write(message.buildRequest(pieceBlock));
      pieces.addRequested(pieceBlock);
      break;
    }
  }
}
