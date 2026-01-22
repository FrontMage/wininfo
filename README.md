# WinInfo

Windows system info + benchmark GUI with CPU, memory, GPU, disk read, and Hugging Face download diagnostics.

## Features
- CPU model info + Cinebench R15 multi/single run
- Memory total
- NVIDIA GPU info via `nvidia-smi`
- Disk read speed via DiskSpd
- Hugging Face download throughput (mirror + hf_transfer)

## Requirements
- Node.js 18+
- Windows 10/11 for full functionality
- `nvidia-smi` in PATH (NVIDIA drivers)

## Binaries
The app expects these in `bin/`:
- `bin/cinebench/R15/cinebench.exe` (Cinebench R15)
- `bin/diskspd.exe` (DiskSpd)
- `bin/cc-hf-env/` (bundled Python env with `huggingface_hub` + `hf_transfer`)

If you don't have them yet, see `scripts/` for helper tooling.

## Development
```powershell
npm install
npm start
```

## Build (Windows)
```powershell
npm run dist
```

## License
MIT
