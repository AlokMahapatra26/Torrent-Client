const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const download = require('./src/download');
const torrentParser = require('./src/torrent-parser');

const app = express();
const upload = multer({ dest: 'uploads/' });

// Store active downloads
const activeDownloads = new Map();

app.set('view engine', 'ejs');
app.use(express.json());
app.use(express.static('public'));
app.use('/downloads', express.static(path.join(__dirname, 'downloads')));

app.get('/', (req, res) => {
  res.render('index');
});

// Get all active downloads
app.get('/api/downloads', (req, res) => {
  const downloads = Array.from(activeDownloads.entries()).map(([id, info]) => ({
    id,
    ...info
  }));
  res.json(downloads);
});

// Get list of downloaded files
app.get('/api/library', (req, res) => {
  const downloadsDir = path.join(__dirname, 'downloads');
  
  if (!fs.existsSync(downloadsDir)) {
    return res.json([]);
  }
  
  const files = fs.readdirSync(downloadsDir).map(filename => {
    const filepath = path.join(downloadsDir, filename);
    const stats = fs.statSync(filepath);
    const ext = path.extname(filename).toLowerCase();
    
    let type = 'file';
    if (['.mp4', '.webm', '.mkv', '.avi', '.mov'].includes(ext)) type = 'video';
    else if (['.mp3', '.wav', '.ogg', '.m4a', '.flac'].includes(ext)) type = 'audio';
    else if (['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext)) type = 'image';
    else if (['.pdf'].includes(ext)) type = 'pdf';
    
    return {
      name: filename,
      size: stats.size,
      type: type,
      modified: stats.mtime,
      url: `/downloads/${encodeURIComponent(filename)}`
    };
  });
  
  res.json(files);
});

// Delete file
app.delete('/api/library/:filename', (req, res) => {
  const filename = decodeURIComponent(req.params.filename);
  const filepath = path.join(__dirname, 'downloads', filename);
  
  try {
    if (fs.existsSync(filepath)) {
      fs.unlinkSync(filepath);
      res.json({ success: true });
    } else {
      res.status(404).json({ error: 'File not found' });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// SSE endpoint for progress updates
app.get('/progress/:id', (req, res) => {
  const downloadId = req.params.id;
  
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const interval = setInterval(() => {
    const downloadInfo = activeDownloads.get(downloadId);
    
    if (downloadInfo) {
      res.write(`data: ${JSON.stringify(downloadInfo)}\n\n`);
      
      if (downloadInfo.complete || downloadInfo.cancelled || downloadInfo.error) {
        clearInterval(interval);
        setTimeout(() => {
          activeDownloads.delete(downloadId);
          res.end();
        }, 5000);
      }
    } else {
      res.write(`data: ${JSON.stringify({ error: true })}\n\n`);
      clearInterval(interval);
      res.end();
    }
  }, 500);

  req.on('close', () => {
    clearInterval(interval);
  });
});

// Update speed limits
app.post('/api/speed-limits', (req, res) => {
  const { downloadLimit, uploadLimit } = req.body;
  // Store in a global or pass to download module
  global.speedLimits = {
    download: downloadLimit * 1024, // Convert KB/s to bytes/s
    upload: uploadLimit * 1024
  };
  res.json({ success: true });
});

// Cancel download
app.post('/cancel/:id', (req, res) => {
  const downloadId = req.params.id;
  const downloadInfo = activeDownloads.get(downloadId);
  
  if (downloadInfo) {
    downloadInfo.cancelled = true;
    if (downloadInfo.cancelCallback) {
      downloadInfo.cancelCallback();
    }
    res.json({ success: true });
  } else {
    res.status(404).json({ error: 'Download not found' });
  }
});

app.post('/download', upload.single('torrent'), (req, res) => {
  try {
    const torrentPath = req.file.path;
    const torrent = torrentParser.open(torrentPath);
    
    const filename = torrent.info.name.toString('utf8');
    const outputPath = path.join(__dirname, 'downloads', filename);
    
    const totalSize = torrent.info.files ?
      torrent.info.files.map(f => f.length).reduce((a, b) => a + b) :
      torrent.info.length;
    
    const downloadId = Date.now().toString();
    
    activeDownloads.set(downloadId, {
      filename: filename,
      totalSize: totalSize,
      downloaded: 0,
      uploaded: 0,
      downloadSpeed: 0,
      uploadSpeed: 0,
      percentage: 0,
      complete: false,
      cancelled: false,
      error: false,
      startTime: Date.now(),
      cancelCallback: null,
      peers: { active: 0, total: 0 }
    });
    
    console.log('\n=== Starting Download ===');
    console.log('ID:', downloadId);
    console.log('File:', filename);
    console.log('Size:', formatBytes(totalSize));
    console.log('========================\n');

    const cancelCallback = download(torrent, outputPath, (stats) => {
      const downloadInfo = activeDownloads.get(downloadId);
      if (downloadInfo && !downloadInfo.cancelled) {
        activeDownloads.set(downloadId, {
          ...downloadInfo,
          ...stats
        });
      }
    });
    
    const downloadInfo = activeDownloads.get(downloadId);
    if (downloadInfo) {
      downloadInfo.cancelCallback = cancelCallback;
    }
    
    res.json({ 
      message: 'Download started',
      filename: filename,
      downloadId: downloadId
    });
  } catch (error) {
    console.error('Error:', error);
    res.status(500).json({ error: error.message });
  }
});

function formatBytes(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(2) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

app.listen(3000, () => {
  console.log('Server running on http://localhost:3000');
});
