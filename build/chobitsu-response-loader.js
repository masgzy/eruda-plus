/* eslint quotes: off */
const MAX_CAPTURE_BYTES = 256 * 1024
const MAX_CACHE_BYTES = 4 * 1024 * 1024
const MAX_CACHE_ENTRIES = 128

module.exports = function patchChobitsu(source) {
  let code = source.toString()
  if (this.resourcePath.endsWith('/lib/request.js')) {
    const xhrMetaTarget = `        var resTxt = '';\n        var update = function () {\n            _this.emit('done', _this.id, {\n                status: xhr.status,\n                size: getSize(xhr, false, _this.url),\n                time: (0, now_1.default)(),\n                resTxt: resTxt,\n            });\n        };`
    const xhrMetaReplacement = `        var resTxt = '';\n        var responseTruncated = false;\n        var update = function () {\n            _this.emit('done', _this.id, {\n                status: xhr.status,\n                size: getSize(xhr, false, _this.url),\n                time: (0, now_1.default)(),\n                resTxt: resTxt,\n                responseTruncated: responseTruncated,\n            });\n        };`
    if (!code.includes(xhrMetaTarget))
      throw new Error('Unable to add bounded XHR metadata')
    code = code.replace(xhrMetaTarget, xhrMetaReplacement)

    const xhrBodyTarget = `        if (resType === 'blob' &&\n            (type.type === 'text' ||\n                type.subType === 'javascript' ||\n                type.subType === 'json')) {\n            readBlobAsText(xhr.response, function (err, result) {\n                if (result)\n                    resTxt = result;\n                update();\n            });\n        }\n        else {\n            if (resType === '' || resType === 'text')\n                resTxt = xhr.responseText;\n            if (resType === 'json')\n                resTxt = JSON.stringify(xhr.response);\n            update();\n        }`
    const xhrBodyReplacement = `        if (resType === 'blob' &&\n            (type.type === 'text' ||\n                type.subType === 'javascript' ||\n                type.subType === 'json')) {\n            if (xhr.response.size > ${MAX_CAPTURE_BYTES}) {\n                responseTruncated = true;\n                update();\n            }\n            else {\n                readBlobAsText(xhr.response, function (err, result) {\n                    if (result) {\n                        responseTruncated = result.length > ${MAX_CAPTURE_BYTES};\n                        resTxt = result.slice(0, ${MAX_CAPTURE_BYTES});\n                    }\n                    update();\n                });\n            }\n        }\n        else {\n            if (resType === '' || resType === 'text') {\n                var responseText = xhr.responseText;\n                responseTruncated = responseText.length > ${MAX_CAPTURE_BYTES};\n                resTxt = responseText.slice(0, ${MAX_CAPTURE_BYTES});\n            }\n            if (resType === 'json') {\n                var contentLength = Number(xhr.getResponseHeader('Content-Length') || 0);\n                if (contentLength > ${MAX_CAPTURE_BYTES}) responseTruncated = true;\n                else resTxt = JSON.stringify(xhr.response).slice(0, ${MAX_CAPTURE_BYTES});\n            }\n            update();\n        }`
    if (!code.includes(xhrBodyTarget))
      throw new Error('Unable to bound XHR body capture')
    code = code.replace(xhrBodyTarget, xhrBodyReplacement)
    const jsonTarget = `                if (contentLength > ${MAX_CAPTURE_BYTES}) responseTruncated = true;\n                else resTxt = JSON.stringify(xhr.response).slice(0, ${MAX_CAPTURE_BYTES});`
    const jsonReplacement = `                if (!contentLength || contentLength > ${MAX_CAPTURE_BYTES}) responseTruncated = true;\n                else resTxt = JSON.stringify(xhr.response).slice(0, ${MAX_CAPTURE_BYTES});`
    if (!code.includes(jsonTarget))
      throw new Error('Unable to bound JSON XHR serialization')
    code = code.replace(jsonTarget, jsonReplacement)
    const sizeTarget = 'size = lenToUtf8Bytes(resTxt);'
    if (!code.includes(sizeTarget))
      throw new Error('Unable to bound XHR size estimation')
    code = code.replace(
      sizeTarget,
      `size = resTxt.length * 2;`
    )

    const fetchTarget = `            var type = getType(res.headers.get('Content-Type'));\n            res.text().then(function (resTxt) {`
    const fetchReplacement = `            var type = getType(res.headers.get('Content-Type'));\n            readBoundedResponse(res, ${MAX_CAPTURE_BYTES}).then(function (captured) {\n                var resTxt = captured.text;`
    if (!code.includes(fetchTarget))
      throw new Error('Unable to bound Fetch body capture')
    code = code.replace(fetchTarget, fetchReplacement)
    const dataTarget = `                    resTxt: resTxt,\n                    resHeaders: getFetchHeaders(res),`
    const dataReplacement = `                    resTxt: resTxt,\n                    responseTruncated: captured.truncated,\n                    resHeaders: getFetchHeaders(res),`
    if (!code.includes(dataTarget))
      throw new Error('Unable to add Fetch truncation metadata')
    code = code.replace(dataTarget, dataReplacement)

    const helper = `
function readBoundedResponse(response, maxBytes) {
    var contentType = response.headers.get('Content-Type') || '';
    if (/^text\\/event-stream/i.test(contentType)) {
        return Promise.resolve({ text: '', truncated: true });
    }
    if (!/^(text\\/|application\\/(json|[^;]+\\+json|xml|[^;]+\\+xml|javascript|x-www-form-urlencoded)|image\\/svg\\+xml)/i.test(contentType)) {
        return Promise.resolve({ text: '', truncated: false });
    }
    var clone = response.clone();
    if (!clone.body || typeof clone.body.getReader !== 'function') {
        return Promise.resolve({ text: '', truncated: true });
    }
    var reader = clone.body.getReader();
    if (typeof TextDecoder !== 'function') {
        reader.cancel();
        return Promise.resolve({ text: '', truncated: true });
    }
    var decoder = new TextDecoder();
    var chunks = [];
    var bytesRead = 0;
    function finish(truncated) {
        if (truncated) reader.cancel();
        chunks.push(decoder.decode());
        return { text: chunks.join(''), truncated: truncated };
    }
    function readNext() {
        return reader.read().then(function (part) {
            if (part.done) return finish(false);
            var remaining = maxBytes - bytesRead;
            var bytes = part.value;
            var accepted = bytes.length > remaining ? bytes.subarray(0, remaining) : bytes;
            bytesRead += accepted.length;
            if (accepted.length) chunks.push(decoder.decode(accepted, { stream: true }));
            if (bytes.length > remaining || bytesRead >= maxBytes) return finish(true);
            return readNext();
        });
    }
    return readNext().catch(function () {
        reader.cancel();
        return { text: chunks.join(''), truncated: true };
    });
}
`
    const insertAt = 'FetchRequest.prototype.send = function (fetchResult) {'
    if (!code.includes(insertAt))
      throw new Error('Unable to insert bounded response reader')
    code = code.replace(insertAt, helper + insertAt)
    return code
  }

  if (this.resourcePath.endsWith('/domains/Network.js')) {
    const mapTarget = 'var resTxtMap = new Map();'
    const mapReplacement = `var resTxtMap = new Map();\nvar resTxtBytes = 0;\nfunction storeResponseBody(id, body) {\n    body = typeof body === 'string' ? body : '';\n    if (body.length > ${MAX_CAPTURE_BYTES}) body = body.slice(0, ${MAX_CAPTURE_BYTES});\n    if (resTxtMap.has(id)) { resTxtBytes -= resTxtMap.get(id).length * 2; resTxtMap.delete(id); }\n    resTxtMap.set(id, body);\n    resTxtBytes += body.length * 2;\n    while (resTxtMap.size > ${MAX_CACHE_ENTRIES} || resTxtBytes > ${MAX_CACHE_BYTES}) {\n        var oldest = resTxtMap.keys().next().value;\n        var removed = resTxtMap.get(oldest) || '';\n        resTxtBytes -= removed.length * 2;\n        resTxtMap.delete(oldest);\n    }\n}`
    if (!code.includes(mapTarget))
      throw new Error('Unable to bound response body cache')
    code = code.replace(mapTarget, mapReplacement)
    const setTarget = 'resTxtMap.set(id, data.resTxt);'
    if (!code.includes(setTarget))
      throw new Error('Unable to bound cached response insertion')
    code = code.replace(setTarget, 'storeResponseBody(id, data.resTxt);')
    const truncationTarget = 'encodedDataLength: data.size,'
    if (!code.includes(truncationTarget))
      throw new Error('Unable to propagate response truncation state')
    return code.replace(
      truncationTarget,
      'encodedDataLength: data.size, responseTruncated: !!data.responseTruncated,'
    )
  }
  return code
}
