const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let cachedSystemCudaDemucs = null;

function getPortablePythonPath(rootDir) {
  return path.join(rootDir, 'runtime', 'python', 'python.exe');
}

function hasSystemCudaDemucs() {
  if (cachedSystemCudaDemucs !== null) return cachedSystemCudaDemucs;
  try {
    const out = execFileSync(
      'python',
      ['-c', 'import torch, demucs, soundfile; print("CUDA_OK" if torch.cuda.is_available() else "NO")'],
      { windowsHide: true, encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }
    );
    cachedSystemCudaDemucs = out.trim().includes('CUDA_OK');
  } catch {
    cachedSystemCudaDemucs = false;
  }
  return cachedSystemCudaDemucs;
}

function resolvePython(task, rootDir) {
  const portable = getPortablePythonPath(rootDir);
  const hasPortable = fs.existsSync(portable);

  if (task === 'separate') {
    // Prefer system CUDA Python if the PC has an NVIDIA GPU + CUDA PyTorch + Demucs
    if (hasSystemCudaDemucs()) {
      return {
        exe: 'python',
        env: {
          ...process.env,
          PYTHONUTF8: '1',
          PYTHONIOENCODING: 'utf-8',
        },
        isPortable: false,
      };
    }
  }

  if (hasPortable) {
    return {
      exe: portable,
      env: {
        ...process.env,
        PYTHONUTF8: '1',
        PYTHONIOENCODING: 'utf-8',
        PYTHONNOUSERSITE: '1',
      },
      isPortable: true,
    };
  }

  return {
    exe: 'python',
    env: {
      ...process.env,
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    },
    isPortable: false,
  };
}

module.exports = {
  getPortablePythonPath,
  resolvePython,
};
