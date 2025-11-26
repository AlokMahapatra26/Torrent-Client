# BitTorrent Client

A fully functional BitTorrent client built from scratch using Node.js with no third-party torrent libraries. This project implements the complete BitTorrent protocol including bencode parsing, tracker communication, and peer-to-peer file transfer.

## Features

- Complete BitTorrent protocol implementation from scratch
- Custom bencode encoder/decoder
- UDP tracker communication
- Multi-peer downloading for optimal speed
- Real-time download progress tracking
- Download and upload speed monitoring
- Speed limiting controls
- In-browser media player for videos, audio, and images
- Library management system
- Multiple simultaneous downloads
- Auto-detection of stuck downloads
- Clean, minimal corporate UI design

## Prerequisites

- Node.js (v14 or higher)
- npm or yarn
- A torrent file to test with

## Installation

1. Clone the repository: 

2. Install dependencies: npm install 

## Running the Application

1. Start the server:  node server.js

2. Open your browser and navigate to: http://localhost:3000


3. Upload a .torrent file and click "Start Download"

## How to Use

### Starting a Download

1. Click "Choose File" and select a .torrent file
2. Click "Start Download"
3. Monitor real-time progress including:
   - Downloaded bytes and total size
   - Download/upload speeds
   - Active peers
   - Current piece and block
   - Estimated time remaining

### Managing Downloads

- **Cancel**: Click the "Cancel" button to stop an active download
- **Multiple Downloads**: Start new downloads while others are in progress
- **Speed Limits**: Go to Settings tab to configure max download/upload speeds

### Library

- View all downloaded files in the Library tab
- Play media files directly in browser (video, audio, images)
- Download files to your device
- Delete unwanted files

## Configuration

### Speed Limits

Navigate to the Settings tab to configure:
- Max Download Speed (KB/s) - Set to 0 for unlimited
- Max Upload Speed (KB/s) - Set to 0 for unlimited

Speed limits are applied globally to all active downloads.

## Technology Stack

- **Backend**: Node.js, Express
- **Frontend**: EJS, Vanilla JavaScript
- **File Upload**: Multer
- **Protocols**: UDP (tracker), TCP (peer connections)
- **Real-time Updates**: Server-Sent Events (SSE)

## How It Works

### BitTorrent Protocol Implementation

1. **Bencode Parsing**: Custom implementation to decode .torrent files
2. **Tracker Communication**: 
   - Sends UDP connect request to tracker
   - Receives connection ID
   - Sends announce request with info hash
   - Receives list of peers

3. **Peer Connection**:
   - Establishes TCP connections to peers
   - Performs handshake with protocol identifier
   - Exchanges interested/choke messages
   - Requests pieces in 16KB blocks

4. **Download Management**:
   - Connects to multiple peers simultaneously (up to 30)
   - Tracks requested and received pieces
   - Writes blocks to file at correct offsets
   - Verifies piece integrity with SHA-1 hashes

## Troubleshooting

### No peers found
- Check if the torrent is active and has seeders
- Try a different tracker or torrent file
- Ensure your firewall allows UDP and TCP connections

### Slow download speeds
- Increase the number of connected peers (edit download.js line 66)
- Check your speed limit settings
- Ensure seeders are available for the torrent

### Download stuck
- The application auto-detects stuck downloads after 30 seconds
- Manually cancel and restart if needed
- Check console logs for error messages


## Development

### Key Files to Modify

- **src/download.js**: Download logic and peer management
- **src/tracker.js**: Tracker communication protocol
- **views/index.ejs**: UI layout and styling
- **public/js/app.js**: Client-side functionality

### Adding Features

To add new features:
1. Modify server routes in `server.js`
2. Update download logic in `src/download.js`
3. Add UI components in `views/index.ejs`
4. Implement client-side logic in `public/js/app.js`

## Known Limitations

- Only supports UDP trackers (HTTP tracker support not implemented)
- No magnet link support
- No DHT (Distributed Hash Table) support
- Single-file torrents work best (multi-file torrents experimental)
- No piece verification after download completion

## Contributing

Contributions are welcome. Please follow these steps:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

MIT License - Feel free to use this project for learning or commercial purposes.

## Author

GitHub: [@AlokMahapatra26](https://github.com/AlokMahapatra26)

## Acknowledgments

This project was built to understand the BitTorrent protocol at a low level. No existing torrent libraries were used - everything is implemented from scratch following the official BitTorrent specification.

## Support

If you find this project helpful, consider buying me a coffee:
[Buy Me a Coffee](https://buymeacoffee.com/alokmahapatra)

