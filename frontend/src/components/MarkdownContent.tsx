import React from 'react';
import ReactMarkdown from 'react-markdown';

interface MarkdownContentProps {
  content: string;
  className?: string;
}

export const MarkdownContent: React.FC<MarkdownContentProps> = ({ content, className = '' }) => {
  return (
    <div className={`prose prose-invert max-w-none text-sm leading-relaxed ${className}`}>
      <ReactMarkdown
        components={{
          p: ({ node, ...props }) => <p className="mb-2 last:mb-0" {...props} />,
          ul: ({ node, ...props }) => <ul className="list-disc pl-5 mb-2 space-y-1" {...props} />,
          ol: ({ node, ...props }) => <ol className="list-decimal pl-5 mb-2 space-y-1" {...props} />,
          li: ({ node, ...props }) => <li className="text-slate-300" {...props} />,
          strong: ({ node, ...props }) => <strong className="font-semibold text-white" {...props} />,
          em: ({ node, ...props }) => <em className="italic text-slate-300" {...props} />,
          h1: ({ node, ...props }) => <h1 className="text-lg font-bold text-white mt-3 mb-2" {...props} />,
          h2: ({ node, ...props }) => <h2 className="text-base font-bold text-white mt-3 mb-1.5" {...props} />,
          h3: ({ node, ...props }) => <h3 className="text-sm font-semibold text-slate-100 mt-2.5 mb-1" {...props} />,
          code: ({ node, className, children, ...props }) => (
            <code className="bg-slate-900 border border-slate-800 text-indigo-300 px-1.5 py-0.5 rounded text-xs font-mono" {...props}>
              {children}
            </code>
          ),
          blockquote: ({ node, ...props }) => (
            <blockquote className="border-l-2 border-indigo-500 pl-3 italic text-slate-400 my-2" {...props} />
          )
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
