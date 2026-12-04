'use strict';

/**
 * 极简 multipart/form-data 解析，只为图片上传服务。
 * 返回 { fields: {name: value}, files: [{name, filename, contentType, data}] }
 */
function parseMultipart(buffer, boundary, limits = { maxFiles: 8, maxFileBytes: 12 * 1024 * 1024 }) {
  const delimiter = Buffer.from(`--${boundary}`);
  const parts = [];
  let idx = buffer.indexOf(delimiter);
  if (idx === -1) throw new Error('无效的 multipart 数据');

  while (idx !== -1) {
    let start = idx + delimiter.length;
    if (buffer.slice(start, start + 2).toString() === '--') break; // 结束标记
    if (buffer.slice(start, start + 2).toString() === '\r\n') start += 2;

    const next = buffer.indexOf(delimiter, start);
    if (next === -1) break;
    let end = next;
    if (buffer.slice(end - 2, end).toString() === '\r\n') end -= 2;
    parts.push(buffer.slice(start, end));
    idx = next;
  }

  const fields = {};
  const files = [];
  for (const part of parts) {
    const sep = part.indexOf('\r\n\r\n');
    if (sep === -1) continue;
    const rawHeaders = part.slice(0, sep).toString('utf8');
    const body = part.slice(sep + 4);
    const nameMatch = /name="([^"]*)"/i.exec(rawHeaders);
    const fileMatch = /filename="([^"]*)"/i.exec(rawHeaders);
    const typeMatch = /content-type:\s*([^\r\n]+)/i.exec(rawHeaders);
    if (!nameMatch) continue;
    if (fileMatch) {
      if (body.length > limits.maxFileBytes) {
        throw Object.assign(new Error('单张图片不能超过 12MB'), { status: 413 });
      }
      if (files.length >= limits.maxFiles) {
        throw Object.assign(new Error('一次最多上传 8 张图片'), { status: 413 });
      }
      files.push({
        name: nameMatch[1],
        filename: fileMatch[1],
        contentType: (typeMatch ? typeMatch[1] : 'application/octet-stream').trim().toLowerCase(),
        data: body,
      });
    } else {
      fields[nameMatch[1]] = body.toString('utf8');
    }
  }
  return { fields, files };
}

function boundaryOf(contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  return m ? (m[1] || m[2]).trim() : null;
}

module.exports = { parseMultipart, boundaryOf };
