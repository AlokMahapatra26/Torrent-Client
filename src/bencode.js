'use strict';

function encodeInt(num) {
  return Buffer.from('i' + num + 'e');
}

function encodeString(str) {
  const buf = Buffer.isBuffer(str) ? str : Buffer.from(str);
  return Buffer.concat([Buffer.from(buf.length + ':'), buf]);
}

function encodeList(list) {
  const bufs = [Buffer.from('l')];
  list.forEach(item => bufs.push(encode(item)));
  bufs.push(Buffer.from('e'));
  return Buffer.concat(bufs);
}

function encodeDict(dict) {
  const bufs = [Buffer.from('d')];
  
  const keys = Object.keys(dict).sort();
  
  keys.forEach(key => {
    bufs.push(encodeString(key));
    bufs.push(encode(dict[key]));
  });
  
  bufs.push(Buffer.from('e'));
  return Buffer.concat(bufs);
}

function encode(data) { 
  if (Buffer.isBuffer(data)) {
    return encodeString(data);
  } else if (typeof data === 'string') {
    return encodeString(data);
  } else if (typeof data === 'number') {
    return encodeInt(data);
  } else if (Array.isArray(data)) {
    return encodeList(data);
  } else if (typeof data === 'object') {
    return encodeDict(data);
  }
}

function decodeInt(data, start) {
  const end = data.indexOf('e', start);
  const numStr = data.slice(start + 1, end).toString();
  return {
    value: parseInt(numStr),
    next: end + 1
  };
}

function decodeString(data, start) {
  const colonIndex = data.indexOf(':', start);
  const length = parseInt(data.slice(start, colonIndex).toString());
  const strStart = colonIndex + 1;
  const strEnd = strStart + length;
  
  return {
    value: data.slice(strStart, strEnd),
    next: strEnd
  };
}

function decodeList(data, start) {
  const list = [];
  let pos = start + 1; 
  
  while (data[pos] !== 101) { 
    const decoded = decodeNext(data, pos);
    list.push(decoded.value);
    pos = decoded.next;
  }
  
  return {
    value: list,
    next: pos + 1 
  };
}

function decodeDict(data, start) {
  const dict = {};
  let pos = start + 1; 
  
  while (data[pos] !== 101) { 
    const keyDecoded = decodeString(data, pos);
    const key = keyDecoded.value.toString();
    pos = keyDecoded.next;
    
    
    const valueDecoded = decodeNext(data, pos);
    dict[key] = valueDecoded.value;
    pos = valueDecoded.next;
  }
  
  return {
    value: dict,
    next: pos + 1 
  };
}

function decodeNext(data, start) {
  const char = data[start];
  
  if (char === 105) { 
    return decodeInt(data, start);
  } else if (char === 108) { 
    return decodeList(data, start);
  } else if (char === 100) { 
    return decodeDict(data, start);
  } else if (char >= 48 && char <= 57) { 
    return decodeString(data, start);
  } else {
    throw new Error('Invalid bencode data at position ' + start);
  }
}

function decode(data) {
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
  return decodeNext(buffer, 0).value;
}

module.exports = { encode, decode };
