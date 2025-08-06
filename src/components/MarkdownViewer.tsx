import { useState, useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import './MarkdownViewer.css'
import 'highlight.js/styles/github.css'

interface MarkdownViewerProps {
  fileName: string
  content: string
  filePath: string
  onContentChange: (filePath: string, content: string) => void
  onSave: (filePath: string, content: string) => Promise<void>
}

function MarkdownViewer({ fileName, content, filePath, onContentChange, onSave }: MarkdownViewerProps): JSX.Element {
  const [isEditing, setIsEditing] = useState(false)
  const [editContent, setEditContent] = useState(content)
  const [isSaving, setIsSaving] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Update edit content when prop content changes (e.g., when switching files)
  useEffect(() => {
    setEditContent(content)
    setIsDirty(false)
  }, [content, filePath])

  // Track dirty state
  useEffect(() => {
    const dirty = editContent !== content
    setIsDirty(dirty)
    onContentChange(filePath, editContent)
  }, [editContent, content, filePath, onContentChange])
  const handleEdit = (): void => {
    setIsEditing(true)
    // Focus textarea after state update
    setTimeout(() => {
      textareaRef.current?.focus()
    }, 0)
  }

  const handleCancelEdit = (): void => {
    setEditContent(content) // Reset to original content
    setIsEditing(false)
    setIsDirty(false)
  }

  const handleSave = async (): Promise<void> => {
    try {
      setIsSaving(true)
      await onSave(filePath, editContent)
      setIsEditing(false)
      setIsDirty(false)
    } catch (error) {
      console.error('Failed to save file:', error)
    } finally {
      setIsSaving(false)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    if (e.ctrlKey && e.key === 's') {
      e.preventDefault()
      if (isDirty) {
        void handleSave()
      }
    }
    if (e.key === 'Escape') {
      handleCancelEdit()
    }
  }

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>): void => {
    setEditContent(e.target.value)
  }

  return (
    <div className="markdown-viewer">
      <div className="markdown-viewer-header">
        <div className="markdown-viewer-header-left">
          <h2>{fileName}</h2>
          {isDirty && <span className="markdown-viewer-dirty-indicator">•</span>}
        </div>
        <div className="markdown-viewer-header-right">
          {isEditing ? (
            <div className="markdown-viewer-edit-actions">
              <button
                className="markdown-viewer-action-button save"
                onClick={handleSave}
                disabled={!isDirty || isSaving}
                title="Save (Ctrl+S)"
              >
                {isSaving ? 'Saving...' : 'Save'}
              </button>
              <button
                className="markdown-viewer-action-button cancel"
                onClick={handleCancelEdit}
                disabled={isSaving}
                title="Cancel (Esc)"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              className="markdown-viewer-action-button edit"
              onClick={handleEdit}
              title="Edit file"
            >
              Edit
            </button>
          )}
        </div>
      </div>
      
      <div className="markdown-viewer-content">{isEditing ? (
          <textarea
            ref={textareaRef}
            className="markdown-editor"
            value={editContent}
            onChange={handleTextareaChange}
            onKeyDown={handleKeyDown}
            placeholder="Enter your markdown content here..."
            spellCheck={false}
          />
        ) : (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeHighlight]}
            components={{
              // Custom link renderer to handle vault-relative links
              a: ({ href, children, ...props }) => {
                // For now, just render as regular links
                // In the future, we could handle internal vault links specially
                return (
                  <a href={href} {...props} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                )
              },
              
              // Custom image renderer to handle vault-relative images
              img: ({ src, alt, ...props }) => {
                // For now, just render as regular images
                // In the future, we could resolve vault-relative image paths
                return <img src={src} alt={alt} {...props} />
              },
              
              // Style code blocks
              code: ({ className, children, ...props }) => {
                const match = /language-(\w+)/.exec(className || '')
                return match ? (
                  <code className={className} {...props}>
                    {children}
                  </code>
                ) : (
                  <code className="inline-code" {...props}>
                    {children}
                  </code>
                )
              },
              
              // Style tables
              table: ({ children, ...props }) => (
                <div className="table-wrapper">
                  <table {...props}>{children}</table>
                </div>
              ),
              
              // Style blockquotes
              blockquote: ({ children, ...props }) => (
                <blockquote className="markdown-blockquote" {...props}>
                  {children}
                </blockquote>
              ),
            }}
          >
            {content}
          </ReactMarkdown>
        )}
      </div>
    </div>
  )
}

export default MarkdownViewer