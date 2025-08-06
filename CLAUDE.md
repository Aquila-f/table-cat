# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Primary Development
- `pnpm dev` - Start development server with hot module replacement
- `pnpm build` - Full production build: TypeScript compilation + Vite build + Electron packaging
- `pnpm build:dir` - Build for testing (directory output, no installer)
- `pnpm typecheck` - Run TypeScript type checking
- `pnpm lint` - Run ESLint with strict TypeScript rules
- `pnpm lint:fix` - Auto-fix ESLint issues
- `pnpm format` - Format code with Prettier
- `pnpm format:check` - Check code formatting
- `pnpm test` - Run tests (placeholder for now)
- `pnpm clean` - Clean build artifacts

### Package Management
This project uses `pnpm` as the package manager (evidenced by `pnpm-lock.yaml`).

## Architecture Overview

This is an **Electron + React + TypeScript + Vite** application with the following structure:

### Core Technologies
- **Frontend**: React 18 with TypeScript
- **Build Tool**: Vite with HMR support
- **Desktop Framework**: Electron 30
- **Bundler**: electron-builder for cross-platform packaging

### Application Structure
- **Main Process**: `electron/main.ts` - Electron's main process, handles window creation and app lifecycle
- **Preload Script**: `electron/preload.ts` - Secure bridge between main and renderer processes using contextBridge
- **Renderer Process**: `src/` directory containing React application
  - Entry point: `src/main.tsx`
  - Main component: `src/App.tsx`

### Build Architecture
- **Development**: Vite dev server with electron integration via `vite-plugin-electron/simple`
- **Production**: 
  1. TypeScript compilation
  2. Vite builds the renderer process to `dist/`
  3. Electron main/preload build to `dist-electron/`
  4. electron-builder packages for distribution
- **Output**: Cross-platform installers (NSIS for Windows, DMG for Mac, AppImage for Linux)

### Key Configuration Files
- `vite.config.ts` - Vite configuration with Electron integration
- `electron-builder.json5` - Electron packaging configuration
- `tsconfig.json` & `tsconfig.node.json` - TypeScript configurations for different contexts

### IPC Communication
The preload script exposes a secure IPC interface to the renderer process via `window.ipcRenderer` with methods: `on`, `off`, `send`, `invoke`.

## Security & Architecture Features (Phase 0 Complete)

### Security Model
- **Context Isolation**: Enabled (`contextIsolation: true`)
- **Node Integration**: Disabled (`nodeIntegration: false`) 
- **Process Separation**: Strict main/renderer process separation
- **Single Instance**: App prevents multiple instances with focus restoration
- **CSP**: Content Security Policy enforced in production builds
- **IPC Security**: Whitelisted channels with input validation

### Secure API Contract
- **Versioned API**: `window.app.v1` with typed interfaces
- **No Raw IPC**: Renderer cannot access raw `ipcRenderer`
- **Path Validation**: File operations restricted to allowed directories
- **Channel Whitelist**: Only approved IPC channels permitted

### Observability
- **Structured Logging**: Rotating log files with multiple levels
- **Error Handling**: Global uncaught exception/rejection handlers
- **Feature Flags**: Runtime configuration system
- **Crash Reporting**: Built-in error tracking and logging

### Development Experience
- **TypeScript Strict**: Maximum type safety with strict compiler options
- **ESLint**: Comprehensive rules including security checks
- **Prettier**: Consistent code formatting
- **Path Aliases**: Clean imports with `@/` prefixes
- **Hot Reload**: Fast development with Vite HMR

### Build & CI/CD
- **Reproducible Builds**: electron-builder with consistent naming
- **Multi-platform**: Windows (NSIS + Portable), macOS (DMG), Linux (AppImage + DEB)
- **GitHub Actions**: Automated lint, typecheck, build, and security audit
- **Artifact Management**: Build artifacts with proper retention

### File Structure
```
src/
├── types/api.ts          # Secure IPC API definitions
├── components/           # React components (path alias: @/components)
├── hooks/               # Custom React hooks (path alias: @/hooks)
├── utils/               # Utility functions (path alias: @/utils)
├── services/            # Frontend services (path alias: @/services)
└── stores/              # State management (path alias: @/stores)

electron/
├── main.ts              # Main process with security hardening
├── preload.ts           # Secure preload script with API bridge
└── services/
    ├── ipc-handlers.ts  # IPC request handlers with validation
    ├── logger.ts        # Structured logging service
    └── feature-flags.ts # Feature flag management
```

### Development Notes
- The app uses ESM modules (`"type": "module"` in package.json)
- All async operations properly handled with Promise-based APIs
- Global error handlers prevent silent failures
- Logging available in both main and renderer processes via secure IPC