import { useState, useEffect } from 'react'
import FileExplorer from './components/FileExplorer'
import MarkdownViewer from './components/MarkdownViewer'
import TabBar from './components/TabBar'
import ThemeToggle from './components/ThemeToggle'
import type { VaultDirectory, VaultFile, Vault } from './types/vault'
import './App.css'

interface Tab {
  id: string
  filePath: string
  fileName: string
  content: string
  currentContent: string
  isDirty?: boolean
}

function App(): JSX.Element {
  const [vault, setVault] = useState<Vault | null>(null)
  const [vaultDirectory, setVaultDirectory] = useState<VaultDirectory | null>(null)
  const [tabs, setTabs] = useState<Tab[]>([])
  const [activeTabId, setActiveTabId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Initialize vault on startup
  useEffect(() => {
    const initializeVault = async (): Promise<void> => {
      try {
        if (!window.app) {
          throw new Error('App API not available')
        }

        setLoading(true)
        setError(null)

        // Open the test vault
        const vaultPath = 'C:\\Users\\qwert\\test_table_cat'
        const result = await window.app.vault.openVault(vaultPath)
        
        if (!result.success || !result.vault) {
          throw new Error(result.error || 'Failed to open vault')
        }

        setVault(result.vault)
        
        // Switch to the vault to make it active
        const switchResult = await window.app.vault.switchVault(result.vault.id)
        if (!switchResult.success) {
          throw new Error(switchResult.error || 'Failed to switch vault')
        }

        // Load directory structure
        await loadVaultDirectory()

        await window.app.log.info('Vault initialized successfully', {
          vaultId: result.vault.id,
          path: vaultPath
        })

      } catch (error) {
        const errorMessage = (error as Error).message
        setError(errorMessage)
        await window.app?.log.error('Failed to initialize vault', error as Error)
        console.error('Failed to initialize vault:', error)
      } finally {
        setLoading(false)
      }
    }

    void initializeVault()
  }, [])

  const loadVaultDirectory = async (): Promise<void> => {
    try {
      if (!window.app) {
        return
      }
      
      const directory = await window.app.vault.getVaultDirectory()
      setVaultDirectory(directory)
    } catch (error) {
      console.error('Failed to load vault directory:', error)
      await window.app?.log.error('Failed to load vault directory', error as Error)
    }
  }

  const handleFileSelect = async (file: VaultFile): Promise<void> => {
    try {
      if (!window.app || !file.path.endsWith('.md')) {
        return
      }
      
      // Check if file is already open in a tab
      const existingTab = tabs.find(tab => tab.filePath === file.path)
      if (existingTab) {
        setActiveTabId(existingTab.id)
        return
      }
      
      // Load file content
      const content = await window.app.vault.readVaultFile(file.path)
      
      // Create new tab
      const newTab: Tab = {
        id: `tab-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        filePath: file.path,
        fileName: file.name,
        content,
        currentContent: content,
        isDirty: false
      }
      
      setTabs(prevTabs => [...prevTabs, newTab])
      setActiveTabId(newTab.id)
      
      await window.app.log.debug('File opened in new tab', { path: file.path, tabId: newTab.id })
    } catch (error) {
      console.error('Failed to load file:', error)
      await window.app?.log.error('Failed to load file', error as Error, { path: file.path })
    }
  }

  const handleCreateFile = async (fileName: string, isDirectory: boolean): Promise<void> => {
    try {
      if (!window.app) {
        return
      }
      
      if (isDirectory) {
        await window.app.vault.createVaultDirectory(fileName)
      } else {
        await window.app.vault.writeVaultFile(fileName, '')
      }
      
      // Reload directory to show new file
      await loadVaultDirectory()
      
      await window.app.log.info('Created new item', { fileName, isDirectory })
    } catch (error) {
      console.error('Failed to create file:', error)
      await window.app?.log.error('Failed to create file', error as Error, { fileName })
    }
  }

  const handleDeleteFile = async (filePath: string): Promise<void> => {
    try {
      if (!window.app) {
        return
      }
      
      // Soft delete (move to trash)
      await window.app.vault.deleteVaultFile(filePath, false)
      
      // Close any tabs with this file
      const updatedTabs = tabs.filter(tab => tab.filePath !== filePath)
      setTabs(updatedTabs)
      
      // If the active tab was closed, switch to another tab or clear selection
      const activeTab = tabs.find(tab => tab.id === activeTabId)
      if (activeTab && activeTab.filePath === filePath) {
        if (updatedTabs.length > 0) {
          setActiveTabId(updatedTabs[updatedTabs.length - 1]!.id)
        } else {
          setActiveTabId(null)
        }
      }
      
      // Reload directory to reflect changes
      await loadVaultDirectory()
      
      await window.app.log.info('File moved to trash', { filePath })
    } catch (error) {
      console.error('Failed to delete file:', error)
      await window.app?.log.error('Failed to delete file', error as Error, { filePath })
    }
  }

  const handleRenameFile = async (oldPath: string, newName: string): Promise<void> => {
    try {
      if (!window.app) {
        return
      }
      
      // Calculate new path - replace just the filename portion
      const pathParts = oldPath.split('/')
      pathParts[pathParts.length - 1] = newName
      const newPath = pathParts.join('/')
      
      // Use moveVaultFile for renaming
      await window.app.vault.moveVaultFile(oldPath, newPath)
      
      // Update any open tabs with the old path
      const updatedTabs = tabs.map(tab => {
        if (tab.filePath === oldPath) {
          return {
            ...tab,
            filePath: newPath,
            fileName: newName
          }
        }
        return tab
      })
      setTabs(updatedTabs)
      
      // Reload directory to reflect changes
      await loadVaultDirectory()
      
      await window.app.log.info('File renamed successfully', { oldPath, newPath })
    } catch (error) {
      console.error('Failed to rename file:', error)
      await window.app?.log.error('Failed to rename file', error as Error, { oldPath, newName })
    }
  }

  const handleContentChange = (filePath: string, content: string): void => {
    setTabs(prevTabs => 
      prevTabs.map(tab => {
        if (tab.filePath === filePath) {
          return {
            ...tab,
            currentContent: content,
            isDirty: content !== tab.content
          }
        }
        return tab
      })
    )
  }

  const handleSaveFile = async (filePath: string, content: string): Promise<void> => {
    try {
      if (!window.app) {
        throw new Error('App API not available')
      }
      
      await window.app.vault.writeVaultFile(filePath, content)
      
      // Update the tab's saved content and clear dirty state
      setTabs(prevTabs =>
        prevTabs.map(tab => {
          if (tab.filePath === filePath) {
            return {
              ...tab,
              content,
              currentContent: content,
              isDirty: false
            }
          }
          return tab
        })
      )
      
      await window.app.log.info('File saved successfully', { filePath })
    } catch (error) {
      console.error('Failed to save file:', error)
      await window.app?.log.error('Failed to save file', error as Error, { filePath })
      throw error
    }
  }

  const handleCloseTab = (tabId: string): void => {
    const updatedTabs = tabs.filter(tab => tab.id !== tabId)
    setTabs(updatedTabs)
    
    // If the active tab was closed, switch to another tab or clear selection
    if (activeTabId === tabId) {
      if (updatedTabs.length > 0) {
        // Switch to the tab to the right, or the last tab if this was the rightmost
        const closedTabIndex = tabs.findIndex(tab => tab.id === tabId)
        const newActiveIndex = closedTabIndex < updatedTabs.length ? closedTabIndex : updatedTabs.length - 1
        setActiveTabId(updatedTabs[newActiveIndex]!.id)
      } else {
        setActiveTabId(null)
      }
    }
  }

  if (loading) {
    return (
      <div className="app loading">
        <div className="loading-spinner">Loading vault...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="app error">
        <div className="error-message">
          <h2>Failed to open vault</h2>
          <p>{error}</p>
          <p>Make sure the directory <code>C:\Users\qwert\test_table_cat</code> exists.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <div className="app-header">
        <div className="app-header-left">
          <h1>TableCat</h1>
          {vault && <span className="vault-name">{vault.name}</span>}
        </div>
        <div className="app-header-right">
          <ThemeToggle />
        </div>
      </div>
      
      <div className="app-content">
        <div className="left-pane">
          <FileExplorer
            directory={vaultDirectory}
            onFileSelect={handleFileSelect}
            onCreateFile={handleCreateFile}
            onDeleteFile={handleDeleteFile}
            onRenameFile={handleRenameFile}
            selectedFile={tabs.find(tab => tab.id === activeTabId)?.filePath || null}
          />
        </div>
        
        <div className="right-pane">
          {tabs.length > 0 ? (
            <>
              <TabBar
                tabs={tabs}
                activeTabId={activeTabId}
                onTabSelect={setActiveTabId}
                onTabClose={handleCloseTab}
              />
              <div className="content-area">
                {activeTabId ? (
                  tabs
                    .filter(tab => tab.id === activeTabId)
                    .map(tab => (
                      <MarkdownViewer
                        key={tab.id}
                        fileName={tab.fileName}
                        content={tab.content}
                        filePath={tab.filePath}
                        onContentChange={handleContentChange}
                        onSave={handleSaveFile}
                      />
                    ))
                ) : (
                  <div className="no-active-tab">
                    <p>No active tab selected.</p>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="empty-state">
              <h2>Welcome to TableCat</h2>
              <p>Select a markdown file from the explorer to view its content.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default App
