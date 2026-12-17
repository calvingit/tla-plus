/*
 * tools/lib/ws.js — 极简 WebSocket 客户端，只为与 Chrome DevTools Protocol 通信。
 *
 * Node 内建的 WebSocket（undici）在当前 Chrome 版本下能完成握手却收不到任何
 * 数据帧，所以这里直接用 net.Socket 实现 RFC 6455 的客户端一侧：
 * 只支持文本帧、客户端掩码、分片合并与关闭握手，足够支撑 CDP。
 */
'use strict';

const net = require('net');
const crypto = require('crypto');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeFrame(payload) {
  const data = Buffer.from(payload, 'utf8');
  const length = data.length;
  let header;
  if (length < 126) {
    header = Buffer.alloc(6);
    header[1] = 0x80 | length;
  } else if (length < 65536) {
    header = Buffer.alloc(8);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.alloc(14);
    header[1] = 0x80 | 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(length, 6);
  }
  header[0] = 0x81;
  const mask = crypto.randomBytes(4);
  mask.copy(header, header.length - 4);
  const masked = Buffer.alloc(length);
  for (let i = 0; i < length; i += 1) masked[i] = data[i] ^ mask[i % 4];
  return Buffer.concat([header, masked]);
}

function decodeFrames(buffer, onFrame) {
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const first = buffer[offset];
    const second = buffer[offset + 1];
    const fin = (first & 0x80) !== 0;
    const opcode = first & 0x0f;
    const masked = (second & 0x80) !== 0;
    let length = second & 0x7f;
    let cursor = offset + 2;
    if (length === 126) {
      if (cursor + 2 > buffer.length) break;
      length = buffer.readUInt16BE(cursor);
      cursor += 2;
    } else if (length === 127) {
      if (cursor + 8 > buffer.length) break;
      length = Number(buffer.readBigUInt64BE(cursor));
      cursor += 8;
    }
    let maskKey = null;
    if (masked) {
      if (cursor + 4 > buffer.length) break;
      maskKey = buffer.slice(cursor, cursor + 4);
      cursor += 4;
    }
    if (cursor + length > buffer.length) break;
    let payload = buffer.slice(cursor, cursor + length);
    if (masked) {
      const copy = Buffer.alloc(length);
      for (let i = 0; i < length; i += 1) copy[i] = payload[i] ^ maskKey[i % 4];
      payload = copy;
    }
    offset = cursor + length;
    onFrame({ fin, opcode, payload });
  }
  return buffer.slice(offset);
}

/**
 * connect(url) → Promise<{ send(text), close(), onMessage(fn), onClose(fn) }>
 */
function connect(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const key = crypto.randomBytes(16).toString('base64');
    const socket = net.connect(Number(parsed.port), parsed.hostname, () => {
      socket.write([
        'GET ' + parsed.pathname + ' HTTP/1.1',
        'Host: ' + parsed.host,
        'Upgrade: websocket',
        'Connection: Upgrade',
        'Sec-WebSocket-Key: ' + key,
        'Sec-WebSocket-Version: 13',
        '', ''
      ].join('\r\n'));
    });

    let handshakeDone = false;
    let buffer = Buffer.alloc(0);
    let fragments = [];
    const messageHandlers = [];
    const closeHandlers = [];

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (!handshakeDone) {
        const end = buffer.indexOf('\r\n\r\n');
        if (end < 0) return;
        const head = buffer.slice(0, end).toString('latin1');
        buffer = buffer.slice(end + 4);
        if (!/^HTTP\/1\.1 101/.test(head)) {
          reject(new Error('WebSocket 握手失败：' + head.split('\r\n')[0]));
          socket.destroy();
          return;
        }
        handshakeDone = true;
        resolve({
          send(text) { socket.write(encodeFrame(text)); },
          close() {
            try { socket.write(Buffer.from([0x88, 0x80, 0, 0, 0, 0])); } catch (error) { /* already gone */ }
            socket.end();
          },
          onMessage(fn) { messageHandlers.push(fn); },
          onClose(fn) { closeHandlers.push(fn); }
        });
      }
      if (!handshakeDone) return;
      buffer = decodeFrames(buffer, (frame) => {
        if (frame.opcode === 0x8) {
          socket.end();
          return;
        }
        if (frame.opcode === 0x9) return; // ping：忽略，够用
        if (frame.opcode === 0x0) {
          fragments.push(frame.payload);
          if (frame.fin) {
            const text = Buffer.concat(fragments).toString('utf8');
            fragments = [];
            for (const handler of messageHandlers) handler(text);
          }
          return;
        }
        if (frame.opcode === 0x1) {
          if (!frame.fin) { fragments = [frame.payload]; return; }
          const text = frame.payload.toString('utf8');
          for (const handler of messageHandlers) handler(text);
        }
      });
    });

    socket.on('error', (error) => { if (!handshakeDone) reject(error); });
    socket.on('close', () => { for (const handler of closeHandlers) handler(); });
    setTimeout(() => { if (!handshakeDone) { reject(new Error('WebSocket 握手超时')); socket.destroy(); } }, 10000);
  });
}

module.exports = { connect };
