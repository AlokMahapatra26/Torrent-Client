'use strict';

module.exports = class {
  constructor(torrent) {
    this._torrent = torrent;
    this._queue = [];
    this.choked = true;
  }

  queue(pieceIndex) {
    const pieceLength = this._torrent.info['piece length'];
    const totalLength = this._torrent.info.files ?
      this._torrent.info.files.map(f => f.length).reduce((a, b) => a + b) :
      this._torrent.info.length;
    
    // Calculate actual length for this piece (last piece may be shorter)
    const numPieces = Math.ceil(totalLength / pieceLength);
    const isLastPiece = pieceIndex === numPieces - 1;
    const thisPieceLength = isLastPiece ? 
      totalLength - (pieceIndex * pieceLength) : 
      pieceLength;
    
    const nBlocks = Math.ceil(thisPieceLength / 16384);
    
    // Add all blocks for this piece to queue
    for (let i = 0; i < nBlocks; i++) {
      const isLastBlock = i === nBlocks - 1;
      const blockLength = isLastBlock ? 
        thisPieceLength - (i * 16384) : 
        16384;
      
      const pieceBlock = {
        index: pieceIndex,
        begin: i * 16384,
        length: blockLength
      };
      this._queue.push(pieceBlock);
    }
  }

  deque() { 
    return this._queue.shift(); 
  }

  peek() { 
    return this._queue[0]; 
  }

  length() { 
    return this._queue.length; 
  }
};
