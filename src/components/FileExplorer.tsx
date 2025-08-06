import { useState, useRef, useEffect } from 'react'
import type { VaultDirectory, VaultFile } from '../types/vault'
import './FileExplorer.css'

interface FileExplorerProps {
  directory: VaultDirectory | null
  onFileSelect: (file: VaultFile) => void
  onCreateFile: (fileName: string, isDirectory: boolean) => void
  onDeleteFile: (filePath: string) => void
  onRenameFile: (oldPath: string, newName: string) => void
  selectedFile: string | null
}

interface ContextMenuProps {
  x: number
  y: number
  targetPath?: string | undefined
  isDirectory?: boolean | undefined
  onClose: () => void
  onCreateFile: (fileName: string, isDirectory: boolean) => void
  onDeleteFile: (filePath: string) => void
  onRenameFile: (oldPath: string, newName: string) => void
}

function ContextMenu({ x, y, targetPath, onClose, onCreateFile, onDeleteFile, onRenameFile }: ContextMenuProps): JSX.Element {
  const menuRef = useRef<HTMLDivElement>(null)
  const [newItemName, setNewItemName] = useState('')
  const [showNewItemInput, setShowNewItemInput] = useState<'file' | 'folder' | 'rename' | null>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent): void => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        onClose()
      }
    }

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [onClose])

  const handleCreateNew = (type: 'file' | 'folder'): void => {
    setShowNewItemInput(type)
  }

  const handleRename = (): void => {
    if (targetPath) {
      const fileName = targetPath.split('/').pop() || targetPath
      setNewItemName(fileName)
      setShowNewItemInput('rename')
    }
  }

  const handleSubmitNewItem = (): void => {
    if (!newItemName.trim()) {
      return
    }

    if (showNewItemInput === 'rename') {
      if (targetPath) {
        onRenameFile(targetPath, newItemName.trim())
      }
    } else {
      let fileName = newItemName.trim()
      const isFolder = showNewItemInput === 'folder'

      // Add .md extension for files if not present
      if (!isFolder && !fileName.includes('.')) {
        fileName += '.md'
      }

      // Create path relative to target directory
      const fullPath = targetPath ? `${targetPath}/${fileName}` : fileName
      
      onCreateFile(fullPath, isFolder)
    }
    
    onClose()
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter') {
      handleSubmitNewItem()
    } else if (e.key === 'Escape') {
      setShowNewItemInput(null)
      setNewItemName('')
    }
  }

  const handleDelete = (): void => {
    if (targetPath) {
      onDeleteFile(targetPath)
      onClose()
    }
  }

  return (
    <div
      ref={menuRef}
      className="context-menu"
      style={{ left: x, top: y }}
    >
      {showNewItemInput ? (
        <div className="context-menu-input">
          <input
            type="text"
            value={newItemName}
            onChange={(e) => setNewItemName(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={showNewItemInput === 'rename' ? 'Enter new name...' : `Enter ${showNewItemInput} name...`}
            autoFocus
          />
          <div className="context-menu-input-actions">
            <button onClick={handleSubmitNewItem} disabled={!newItemName.trim()}>
              {showNewItemInput === 'rename' ? 'Rename' : 'Create'}
            </button>
            <button onClick={() => {
              setShowNewItemInput(null)
              setNewItemName('')
            }}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="context-menu-item" onClick={() => handleCreateNew('file')}>
            New File
          </div>
          <div className="context-menu-item" onClick={() => handleCreateNew('folder')}>
            New Folder
          </div>
          {targetPath && (
            <>
              <div className="context-menu-separator" />
              <div className="context-menu-item" onClick={handleRename}>
                Rename
              </div>
              <div 
                className="context-menu-item context-menu-item-danger" 
                onClick={handleDelete}
              >
                Delete
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}

interface TreeItemProps {
  item: VaultFile | VaultDirectory
  depth: number
  onFileSelect: (file: VaultFile) => void
  onDeleteFile: (filePath: string) => void
  onCreateFile: (fileName: string, isDirectory: boolean) => void
  onRenameFile: (oldPath: string, newName: string) => void
  selectedFile: string | null
  onContextMenu: (e: React.MouseEvent, path: string, isDirectory: boolean) => void
}

function TreeItem({ item, depth, onFileSelect, onDeleteFile, onCreateFile, onRenameFile, selectedFile, onContextMenu }: TreeItemProps): JSX.Element {
  const [isExpanded, setIsExpanded] = useState(depth === 0)
  const isDirectory = 'children' in item
  const isSelected = selectedFile === item.path
  const isMarkdown = !isDirectory && item.name.endsWith('.md')

  const handleClick = (): void => {
    if (isDirectory) {
      setIsExpanded(!isExpanded)
    } else if (isMarkdown) {
      onFileSelect(item as VaultFile)
    }
  }

  const handleRightClick = (e: React.MouseEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    onContextMenu(e, item.path, isDirectory)
  }

  const renderToggleIcon = (): JSX.Element | null => {
    if (!isDirectory) {
      return null
    }
    return (
      <span className="tree-item-toggle">
        {isExpanded ? '▼' : '▶'}
      </span>
    )
  }

  return (
    <div className="tree-item">
      <div 
        className={`tree-item-content ${isSelected ? 'selected' : ''} ${isMarkdown || isDirectory ? 'clickable' : ''}`}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
        onClick={handleClick}
        onContextMenu={handleRightClick}
      >
        {renderToggleIcon()}
        <span className="tree-item-name">{item.name}</span>
      </div>
      
      {isDirectory && isExpanded && (
        <div className="tree-item-children">
          {(item as VaultDirectory).children
            .sort((a, b) => {
              // Directories first, then files
              const aIsDir = 'children' in a
              const bIsDir = 'children' in b
              if (aIsDir && !bIsDir) {
                return -1
              }
              if (!aIsDir && bIsDir) {
                return 1
              }
              return a.name.localeCompare(b.name)
            })
            .map((child) => (
              <TreeItem
                key={child.path}
                item={child}
                depth={depth + 1}
                onFileSelect={onFileSelect}
                onDeleteFile={onDeleteFile}
                onCreateFile={onCreateFile}
                onRenameFile={onRenameFile}
                selectedFile={selectedFile}
                onContextMenu={onContextMenu}
              />
            ))}
        </div>
      )}
    </div>
  )
}

function FileExplorer({ directory, onFileSelect, onCreateFile, onDeleteFile, onRenameFile, selectedFile }: FileExplorerProps): JSX.Element {
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    targetPath?: string | undefined
    isDirectory?: boolean | undefined
  } | null>(null)

  const handleContextMenu = (e: React.MouseEvent, path?: string, isDirectory?: boolean): void => {
    e.preventDefault()
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      targetPath: path,
      isDirectory,
    })
  }

  const handleCloseContextMenu = (): void => {
    setContextMenu(null)
  }

  if (!directory) {
    return (
      <div className="file-explorer">
        <div className="file-explorer-header">
          <h3>Files</h3>
        </div>
        <div className="file-explorer-empty">
          No vault loaded
        </div>
      </div>
    )
  }

  return (
    <div className="file-explorer">
      <div className="file-explorer-header">
        <h3>Files</h3>
      </div>

      <div 
        className="file-explorer-content"
        onContextMenu={(e) => handleContextMenu(e)}
      >
        <TreeItem
          item={directory}
          depth={0}
          onFileSelect={onFileSelect}
          onDeleteFile={onDeleteFile}
          onCreateFile={onCreateFile}
          onRenameFile={onRenameFile}
          selectedFile={selectedFile}
          onContextMenu={handleContextMenu}
        />
      </div>

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          targetPath={contextMenu.targetPath}
          isDirectory={contextMenu.isDirectory}
          onClose={handleCloseContextMenu}
          onCreateFile={onCreateFile}
          onDeleteFile={onDeleteFile}
          onRenameFile={onRenameFile}
        />
      )}
    </div>
  )
}

export default FileExplorer