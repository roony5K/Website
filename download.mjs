export async function handler(event) {
  const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Method not allowed. Use POST.' })
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const targetUrl = (body.url || '').trim();

    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'A valid http(s) video URL is required.' })
      };
    }

    // 1. Direct media files (.mp4, .webm, .mp3, etc.)
    if (/\.(mp4|webm|mov|m4v|mp3|m4a|ogg)(\?|$)/i.test(targetUrl)) {
      const filename = targetUrl.split('/').pop().split('?')[0] || 'media-download.mp4';
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          status: 'redirect',
          url: targetUrl,
          filename
        })
      };
    }

    // 2. Platform URLs via configured Cobalt / yt-dlp extraction backend
    const apiBase = (process.env.COBALT_API_URL || '').replace(/\/+$/, '');
    if (!apiBase) {
      return {
        statusCode: 501,
        headers,
        body: JSON.stringify({
          error: 'COBALT_API_URL is not configured in Netlify environment variables. See README.md to connect your extraction backend.'
        })
      };
    }

    const upstreamHeaders = {
      'Accept': 'application/json',
      'Content-Type': 'application/json'
    };

    if (process.env.COBALT_API_KEY) {
      upstreamHeaders['Authorization'] = `Api-Key ${process.env.COBALT_API_KEY}`;
    }

    const upstreamRes = await fetch(apiBase, {
      method: 'POST',
      headers: upstreamHeaders,
      body: JSON.stringify({
        url: targetUrl,
        videoQuality: body.videoQuality || '720',
        downloadMode: body.downloadMode === 'audio' ? 'audio' : 'auto',
        audioFormat: body.audioFormat || 'mp3',
        filenameStyle: body.filenameStyle || 'pretty'
      })
    });

    const data = await upstreamRes.json().catch(() => ({}));

    if (!upstreamRes.ok || data.status === 'error') {
      return {
        statusCode: upstreamRes.status >= 400 ? upstreamRes.status : 502,
        headers,
        body: JSON.stringify({
          error: data.error?.code || data.error || 'Upstream extraction failed.'
        })
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        status: data.status || 'tunnel',
        url: data.url,
        filename: data.filename || 'video-with-audio.mp4'
      })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: err.message || 'Internal function error.' })
    };
  }
}
