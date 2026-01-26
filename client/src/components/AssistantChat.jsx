import { useState, useEffect, useRef } from 'react';
import { usePageContext } from '../contexts/PageContext';

export default function AssistantChat() {
  const { pageContext } = usePageContext();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [shouldAutoScroll, setShouldAutoScroll] = useState(true);
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const inputRef = useRef(null);

  // Check if user is near bottom of chat
  const checkIfNearBottom = () => {
    const container = messagesContainerRef.current;
    if (!container) return true;
    const threshold = 100; // pixels from bottom
    return container.scrollHeight - container.scrollTop - container.clientHeight < threshold;
  };

  // Handle scroll events to track if user scrolled up
  const handleScroll = () => {
    setShouldAutoScroll(checkIfNearBottom());
  };

  // Scroll to bottom only if user hasn't scrolled up
  useEffect(() => {
    if (shouldAutoScroll) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, shouldAutoScroll]);

  // Focus input when panel opens
  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  // Load conversation history on mount
  useEffect(() => {
    const savedConversationId = localStorage.getItem('shiny_assistant_conversation_id');
    if (savedConversationId) {
      setConversationId(savedConversationId);
      loadConversation(savedConversationId);
    }
  }, []);

  const loadConversation = async (convId) => {
    try {
      const res = await fetch(`/api/assistant/conversations/${convId}`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setMessages(data.messages.map(m => ({
          role: m.role,
          content: m.content,
        })));
      } else {
        // Conversation not found, clear it
        localStorage.removeItem('shiny_assistant_conversation_id');
        setConversationId(null);
      }
    } catch (err) {
      console.error('Failed to load conversation:', err);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMessage = input.trim();
    setInput('');
    setShouldAutoScroll(true); // Auto-scroll when user sends a message
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setLoading(true);

    try {
      const res = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message: userMessage,
          conversation_id: conversationId,
          page_context: pageContext,
        }),
      });

      if (!res.ok) throw new Error('Failed to get response');

      const data = await res.json();

      // Save conversation ID
      if (data.conversation_id && data.conversation_id !== conversationId) {
        setConversationId(data.conversation_id);
        localStorage.setItem('shiny_assistant_conversation_id', data.conversation_id);
      }

      setMessages(prev => [...prev, { role: 'assistant', content: data.response }]);
    } catch (err) {
      console.error('Chat error:', err);
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: 'Sorry, I encountered an error. Please try again.'
      }]);
    } finally {
      setLoading(false);
    }
  };

  const handleNewConversation = () => {
    setMessages([]);
    setConversationId(null);
    localStorage.removeItem('shiny_assistant_conversation_id');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  return (
    <>
      {/* Floating Button */}
      <button
        onClick={() => setIsOpen(true)}
        className={`fixed bottom-6 right-6 bg-gradient-to-br from-blue-600 to-red-500 text-white rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2 px-4 py-3 z-40 ${isOpen ? 'scale-0' : 'scale-100'}`}
        title="Ask Claude"
      >
        <span className="text-xl">🧪</span>
        <span className="text-sm font-medium">Lab Assistant</span>
      </button>

      {/* Chat Panel Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/20 z-40"
          onClick={() => setIsOpen(false)}
        />
      )}

      {/* Chat Panel */}
      <div
        className={`fixed bottom-0 right-0 w-full sm:w-[420px] sm:right-6 sm:bottom-6 bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl z-50 flex flex-col transition-all duration-300 ${
          isOpen ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
        style={{ maxHeight: 'calc(100vh - 100px)', height: '600px' }}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-gray-100 bg-gradient-to-r from-blue-600 to-red-500 rounded-t-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-white">
              <span className="text-xl">🧪</span>
              <h3 className="font-semibold">Claude, your lab assistant</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleNewConversation}
                className="text-white/80 hover:text-white text-sm px-2 py-1 rounded hover:bg-white/10 transition-colors"
                title="New conversation"
              >
                New chat
              </button>
              <button
                onClick={() => setIsOpen(false)}
                className="text-white/80 hover:text-white p-1 rounded hover:bg-white/10 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
          {/* Page Context Indicator */}
          {pageContext.page_type === 'experiment_detail' && pageContext.experiment_name && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-blue-100/90">
              <span>📍</span>
              <span>Viewing: {pageContext.experiment_name}</span>
            </div>
          )}
          {pageContext.page_type === 'team_profile' && pageContext.user_name && (
            <div className="mt-2 flex items-center gap-1.5 text-xs text-blue-100/90">
              <span>📍</span>
              <span>Viewing: {pageContext.user_name}'s profile</span>
            </div>
          )}
        </div>

        {/* Messages */}
        <div
          ref={messagesContainerRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto p-4 space-y-4"
        >
          {messages.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              <span className="text-4xl block mb-3">🔬</span>
              <p className="font-medium text-gray-700">Hey! I'm your lab assistant.</p>
              <p className="text-sm mt-1">Ask about anything: general stuff, Layercode, how Shiny works, or something specific to one of your experiments.</p>
              <div className="mt-4 space-y-2">
                <button
                  onClick={() => setInput("How does Shiny calculate primary vs. secondary KPIs?")}
                  className="block w-full text-left px-3 py-2 text-sm bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  "How does Shiny calculate primary vs. secondary KPIs?"
                </button>
                <button
                  onClick={() => setInput("Who are Layercode's main competitors?")}
                  className="block w-full text-left px-3 py-2 text-sm bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  "Who are Layercode's main competitors?"
                </button>
                <button
                  onClick={() => setInput("Who on the team should help with this experiment?")}
                  className="block w-full text-left px-3 py-2 text-sm bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  "Who on the team should help with this experiment?"
                </button>
                <button
                  onClick={() => setInput("What tasks are left on my experiment?")}
                  className="block w-full text-left px-3 py-2 text-sm bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  "What tasks are left on my experiment?"
                </button>
                <button
                  onClick={() => setInput("What's VAPI doing lately?")}
                  className="block w-full text-left px-3 py-2 text-sm bg-gray-50 hover:bg-gray-100 rounded-lg transition-colors"
                >
                  "What's VAPI doing lately?"
                </button>
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] px-4 py-2 rounded-2xl ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white rounded-br-md'
                      : 'bg-gray-100 text-gray-800 rounded-bl-md'
                  }`}
                >
                  <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 text-gray-800 px-4 py-2 rounded-2xl rounded-bl-md">
                <div className="flex items-center gap-1">
                  <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                  <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                  <span className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
                </div>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <form onSubmit={handleSubmit} className="p-4 border-t border-gray-100">
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Ask Claude anything"
              rows={1}
              className="flex-1 px-4 py-2 border border-gray-200 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
              style={{ maxHeight: '120px' }}
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
