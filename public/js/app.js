let activeEventSources = new Map();

// Tab switching
document.querySelectorAll('.tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const targetTab = tab.dataset.tab;
    
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    
    tab.classList.add('active');
    document.getElementById(targetTab + '-tab').classList.add('active');
    
    if (targetTab === 'library') {
      loadLibrary();
    } else if (targetTab === 'download') {
      refreshActiveDownloads();
    }
  });
});

// Utility functions
function formatBytes(bytes) {
  if (bytes < 1024) return [bytes.toFixed(0), 'B'];
  if (bytes < 1024 * 1024) return [(bytes / 1024).toFixed(2), 'KB'];
  if (bytes < 1024 * 1024 * 1024) return [(bytes / (1024 * 1024)).toFixed(2), 'MB'];
  return [(bytes / (1024 * 1024 * 1024)).toFixed(2), 'GB'];
}

function formatSpeed(bytesPerSecond) {
  if (bytesPerSecond < 1024) return [bytesPerSecond.toFixed(0), 'B/s'];
  if (bytesPerSecond < 1024 * 1024) return [(bytesPerSecond / 1024).toFixed(2), 'KB/s'];
  return [(bytesPerSecond / (1024 * 1024)).toFixed(2), 'MB/s'];
}

function formatTime(seconds) {
  if (!seconds || seconds === Infinity) return 'Calculating...';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getFileIcon(type) {
  const icons = {
    video: '🎬',
    audio: '🎵',
    image: '🖼️',
    pdf: '📄',
    file: '📦'
  };
  return icons[type] || icons.file;
}

// Download form
document.getElementById('torrentForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const formData = new FormData(e.target);
  const submitBtn = document.getElementById('submitBtn');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Initializing...';
  
  try {
    const response = await fetch('/download', {
      method: 'POST',
      body: formData
    });
    
    const data = await response.json();
    
    if (response.ok) {
      document.getElementById('fileInput').value = '';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Start Download';
      
      startDownloadTracking(data.downloadId);
    }
  } catch (error) {
    alert('Error: ' + error.message);
    submitBtn.disabled = false;
    submitBtn.textContent = 'Start Download';
  }
});

function startDownloadTracking(downloadId) {
  const eventSource = new EventSource(`/progress/${downloadId}`);
  activeEventSources.set(downloadId, eventSource);
  
  eventSource.onmessage = (event) => {
    const p = JSON.parse(event.data);
    if (p.error) {
      eventSource.close();
      activeEventSources.delete(downloadId);
      return;
    }
    updateDownloadUI(downloadId, p);
    
    if (p.complete || p.cancelled || p.error) {
      setTimeout(() => {
        eventSource.close();
        activeEventSources.delete(downloadId);
      }, 5000);
    }
  };
  
  eventSource.onerror = () => {
    eventSource.close();
    activeEventSources.delete(downloadId);
  };
}

function updateDownloadUI(downloadId, p) {
  let downloadEl = document.getElementById(`download-${downloadId}`);
  
  if (!downloadEl) {
    downloadEl = document.createElement('div');
    downloadEl.id = `download-${downloadId}`;
    downloadEl.className = 'download-item';
    document.getElementById('activeDownloads').appendChild(downloadEl);
  }
  
  const [dlValue, dlUnit] = formatBytes(p.downloaded);
  const [sizeValue, sizeUnit] = formatBytes(p.totalSize);
  const [downSpeedValue, downSpeedUnit] = formatSpeed(p.downloadSpeed);
  const [upSpeedValue, upSpeedUnit] = formatSpeed(p.uploadSpeed);
  
  let statusBanner = '';
  let progressClass = '';
  
  if (p.complete) {
    statusBanner = '<div class="banner complete-banner show">✓ Download Complete</div>';
    progressClass = 'complete';
  } else if (p.cancelled) {
    statusBanner = '<div class="banner cancelled-banner show">✗ Download Cancelled</div>';
  } else if (p.error) {
    statusBanner = `<div class="banner error-banner show">✗ Error: ${p.errorMessage || 'Download failed'}</div>`;
    progressClass = 'error';
  }
  
  downloadEl.innerHTML = `
    ${statusBanner}
    <div class="file-info">${p.filename || 'Downloading...'}</div>
    
    ${!p.complete && !p.cancelled && !p.error ? `
      <div class="action-buttons">
        <button class="danger" onclick="cancelDownload('${downloadId}')">Cancel</button>
      </div>
    ` : ''}
    
    <div class="grid">
      <div class="metric">
        <div class="metric-label">Downloaded</div>
        <div class="metric-value">${dlValue}<span class="metric-unit">${dlUnit}</span></div>
      </div>
      <div class="metric">
        <div class="metric-label">Total Size</div>
        <div class="metric-value">${sizeValue}<span class="metric-unit">${sizeUnit}</span></div>
      </div>
      <div class="metric">
        <div class="metric-label">Download Speed</div>
        <div class="metric-value">${downSpeedValue}<span class="metric-unit">${downSpeedUnit}</span></div>
      </div>
      <div class="metric">
        <div class="metric-label">Upload Speed</div>
        <div class="metric-value">${upSpeedValue}<span class="metric-unit">${upSpeedUnit}</span></div>
      </div>
    </div>

    <div class="section">
      <div class="section-title">Progress</div>
      <div class="progress-bar-bg">
        <div class="progress-bar ${progressClass}" style="width: ${p.percentage}%"></div>
      </div>
      <div class="info-grid">
        <div class="info-label">Percentage</div>
        <div class="info-value">${p.percentage.toFixed(2)}%</div>
        
        <div class="info-label">Peers (Active / Total)</div>
        <div class="info-value">${p.peers.active} / ${p.peers.total}</div>
        
        <div class="info-label">Current Piece</div>
        <div class="info-value">${p.pieces.current} / ${p.pieces.total}</div>
        
        <div class="info-label">Current Block</div>
        <div class="info-value">${p.currentBlock}</div>
        
        <div class="info-label">Pieces Completed</div>
        <div class="info-value">${p.pieces.completed}</div>
        
        <div class="info-label">Elapsed Time</div>
        <div class="info-value">${formatTime(p.elapsedTime)}</div>
        
        <div class="info-label">ETA</div>
        <div class="info-value">${formatTime(p.eta)}</div>
      </div>
    </div>
  `;
}

async function cancelDownload(downloadId) {
  if (!confirm('Are you sure you want to cancel this download?')) return;
  
  try {
    await fetch(`/cancel/${downloadId}`, { method: 'POST' });
  } catch (error) {
    console.error('Cancel error:', error);
  }
}

async function refreshActiveDownloads() {
  try {
    const response = await fetch('/api/downloads');
    const downloads = await response.json();
    
    downloads.forEach(download => {
      if (!activeEventSources.has(download.id)) {
        startDownloadTracking(download.id);
      }
    });
  } catch (error) {
    console.error('Refresh error:', error);
  }
}

// Load library
async function loadLibrary() {
  try {
    const response = await fetch('/api/library');
    const files = await response.json();
    
    const libraryGrid = document.getElementById('libraryGrid');
    
    if (files.length === 0) {
      libraryGrid.innerHTML = '<div class="empty-state">No files downloaded yet</div>';
      return;
    }
    
    libraryGrid.innerHTML = files.map(file => {
      const [sizeValue, sizeUnit] = formatBytes(file.size);
      const canPlay = ['video', 'audio', 'image'].includes(file.type);
      
      return `
        <div class="library-item">
          <div class="file-icon">${getFileIcon(file.type)}</div>
          <div class="file-details">
            <div class="file-name">${file.name}</div>
            <div class="file-meta">${sizeValue} ${sizeUnit} • ${file.type}</div>
          </div>
          <div class="file-actions">
            ${canPlay ? `<button class="secondary" onclick="playFile('${encodeURIComponent(file.name)}', '${file.type}', '${file.url}')">Play</button>` : ''}
            <button class="secondary" onclick="window.open('${file.url}', '_blank')">Download</button>
            <button class="danger" onclick="deleteFile('${encodeURIComponent(file.name)}')">Delete</button>
          </div>
        </div>
      `;
    }).join('');
  } catch (error) {
    console.error('Library load error:', error);
  }
}

function playFile(filename, type, url) {
  const modal = document.getElementById('playerModal');
  const playerTitle = document.getElementById('playerTitle');
  const playerContainer = document.getElementById('playerContainer');
  
  playerTitle.textContent = decodeURIComponent(filename);
  
  let player = '';
  if (type === 'video') {
    player = `<video controls autoplay><source src="${url}"></video>`;
  } else if (type === 'audio') {
    player = `<audio controls autoplay><source src="${url}"></audio>`;
  } else if (type === 'image') {
    player = `<img src="${url}">`;
  }
  
  playerContainer.innerHTML = player;
  modal.classList.add('show');
}

document.getElementById('closePlayer').addEventListener('click', () => {
  const modal = document.getElementById('playerModal');
  modal.classList.remove('show');
  document.getElementById('playerContainer').innerHTML = '';
});

async function deleteFile(filename) {
  if (!confirm(`Delete ${decodeURIComponent(filename)}?`)) return;
  
  try {
    const response = await fetch(`/api/library/${filename}`, { method: 'DELETE' });
    if (response.ok) {
      loadLibrary();
    }
  } catch (error) {
    console.error('Delete error:', error);
  }
}

async function saveSpeedLimits() {
  const downloadLimit = parseInt(document.getElementById('downloadLimit').value) || 0;
  const uploadLimit = parseInt(document.getElementById('uploadLimit').value) || 0;
  
  try {
    await fetch('/api/speed-limits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ downloadLimit, uploadLimit })
    });
    alert('Speed limits saved!');
  } catch (error) {
    alert('Error saving settings');
  }
}

// Auto-refresh active downloads on page load
refreshActiveDownloads();
setInterval(refreshActiveDownloads, 30000); // Refresh every 30s
