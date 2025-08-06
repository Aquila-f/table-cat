import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import './MarkdownViewer.css'
import 'highlight.js/styles/github.css'

interface MarkdownViewerProps {
  fileName: string
  content: string
}

function MarkdownViewer({ fileName, content }: MarkdownViewerProps): JSX.Element {
  return (
    <div className="markdown-viewer">
      <div className="markdown-viewer-header">
        <h2>{fileName}</h2>
      </div>
      
      <div className="markdown-viewer-content">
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
      </div>
    </div>
  )
}

export default MarkdownViewer