'use strict';

module.exports = class {
  constructor(torrent) {
    this._torrent = torrent;
    this._requested = [];
    this._received = [];
    
    // Calculate total pieces
    const pieceLength = torrent.info['piece length'];
    const totalLength = torrent.info.files ?
      torrent.info.files.map(f => f.length).reduce((a, b) => a + b) :
      torrent.info.length;
    
    const numPieces = Math.ceil(totalLength / pieceLength);
    
    // Initialize arrays for each piece
    for (let i = 0; i < numPieces; i++) {
      const blocksPerPiece = Math.ceil(pieceLength / 16384);
      this._requested[i] = new Array(blocksPerPiece).fill(false);
      this._received[i] = new Array(blocksPerPiece).fill(false);
    }

    console.log(`Initialized tracking for ${numPieces} pieces`);
  }

  addRequested(pieceBlock) {
    const blockIndex = Math.floor(pieceBlock.begin / 16384);
    
    if (!this._requested[pieceBlock.index]) {
      console.warn(`Piece ${pieceBlock.index} not initialized in _requested`);
      return;
    }
    
    this._requested[pieceBlock.index][blockIndex] = true;
  }

  addReceived(pieceBlock) {
    const blockIndex = Math.floor(pieceBlock.begin / 16384);
    
    if (!this._received[pieceBlock.index]) {
      console.warn(`Piece ${pieceBlock.index} not initialized in _received`);
      return;
    }
    
    this._received[pieceBlock.index][blockIndex] = true;
  }

  needed(pieceBlock) {
    // If everything has been requested, reset to only track received
    if (this._requested.every(blocks => blocks.every(i => i))) {
      this._requested = this._received.map(blocks => blocks.slice());
    }
    
    const blockIndex = Math.floor(pieceBlock.begin / 16384);
    
    // Safety check
    if (!this._requested[pieceBlock.index]) {
      console.warn(`Piece ${pieceBlock.index} doesn't exist (total: ${this._requested.length})`);
      return false;
    }
    
    if (this._requested[pieceBlock.index][blockIndex] === undefined) {
      console.warn(`Block ${blockIndex} in piece ${pieceBlock.index} doesn't exist`);
      return false;
    }
    
    return !this._requested[pieceBlock.index][blockIndex];
  }

  isDone() {
    return this._received.every(blocks => 
      blocks.every(i => i)
    );
  }

  // Get download progress percentage
  percentDone() {
    const downloaded = this._received.reduce((total, blocks) => 
      total + blocks.filter(i => i).length, 0
    );
    const total = this._received.reduce((total, blocks) => 
      total + blocks.length, 0
    );
    return Math.floor((downloaded / total) * 100);
  }
};
