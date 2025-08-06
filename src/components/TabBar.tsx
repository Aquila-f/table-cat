import { useState } from 'react'
import './TabBar.css'

interface Tab {
  id: string
  filePath: string
  fileName: string
  content: string
  isDirty?: boolean
}

interface TabBarProps {
  tabs: Tab[]
  activeTabId: string | null
  onTabSelect: (tabId: string) => void
  onTabClose: (tabId: string) => void
}

function TabBar({ tabs, activeTabId, onTabSelect, onTabClose }: TabBarProps): JSX.Element {
  const [draggedTabId, setDraggedTabId] = useState<string | null>(null)

  const handleTabClick = (tabId: string): void => {
    onTabSelect(tabId)
  }

  const handleCloseClick = (e: React.MouseEvent, tabId: string): void => {
    e.stopPropagation()
    onTabClose(tabId)
  }

  const handleMiddleClick = (e: React.MouseEvent, tabId: string): void => {
    if (e.button === 1) { // Middle mouse button
      e.preventDefault()
      onTabClose(tabId)
    }
  }

  const handleDragStart = (e: React.DragEvent, tabId: string): void => {
    setDraggedTabId(tabId)
    e.dataTransfer.effectAllowed = 'move'
  }

  const handleDragEnd = (): void => {
    setDraggedTabId(null)
  }

  const handleDragOver = (e: React.DragEvent): void => {
    e.preventDefault()
  }

  const handleDrop = (e: React.DragEvent, targetTabId: string): void => {
    e.preventDefault()
    if (!draggedTabId || draggedTabId === targetTabId) {
      return
    }

    // TODO: Implement tab reordering logic if needed
    // For now, we'll skip this feature to keep the implementation simple
  }

  const getTabDisplayName = (tab: Tab): string => {
    // Remove .md extension for display
    return tab.fileName.replace(/\.md$/, '')
  }

  return (
    <div className="tab-bar">
      <div className="tab-list">
        {tabs.map((tab) => (
          <div
            key={tab.id}
            className={`tab ${activeTabId === tab.id ? 'active' : ''} ${draggedTabId === tab.id ? 'dragging' : ''}`}
            onClick={() => handleTabClick(tab.id)}
            onMouseDown={(e) => handleMiddleClick(e, tab.id)}
            draggable
            onDragStart={(e) => handleDragStart(e, tab.id)}
            onDragEnd={handleDragEnd}
            onDragOver={handleDragOver}
            onDrop={(e) => handleDrop(e, tab.id)}
            title={tab.filePath}
          >
            <span className="tab-name">
              {getTabDisplayName(tab)}
              {tab.isDirty && <span className="tab-dirty-indicator">•</span>}
            </span>
            <button
              className="tab-close"
              onClick={(e) => handleCloseClick(e, tab.id)}
              title="Close tab"
              aria-label={`Close ${tab.fileName}`}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

export default TabBar