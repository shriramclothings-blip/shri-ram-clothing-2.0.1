import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, X, Send, Sparkles } from 'lucide-react';
import { ChatbotService } from '../services';
import { useTenant } from '../context/TenantContext';
import { formatINR } from '../api/client';

export default function ChatWidget() {
  const { config } = useTenant();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const endRef = useRef(null);

  useEffect(() => {
    if (!open || messages.length > 0) return;
    ChatbotService.getSuggestions()
      .then((data) => {
        setSuggestions(data.quick_questions || []);
        setMessages([
          {
            role: 'assistant',
            content:
              data.greeting ||
              `Hi! I'm **${config.assistantName}**, your shopping assistant for **${config.shortName}**. Ask me about products, categories, deals, shipping, or your orders!`,
          },
        ]);
      })
      .catch(() => {
        setMessages([
          {
            role: 'assistant',
            content: `Hi! I'm **${config.assistantName}** from **${config.shortName}**. How can I help you shop today?`,
          },
        ]);
      });
  }, [open, messages.length, config.assistantName, config.shortName]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (textOverride) => {
    const text = String(textOverride ?? input).trim();
    if (!text || loading) return;
    setInput('');
    const nextHistory = [...messages, { role: 'user', content: text }];
    setMessages(nextHistory);
    setLoading(true);
    try {
      const data = await ChatbotService.sendMessage(text, nextHistory.slice(-6));
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.response || 'I am here to help! Try asking about our products or policies.',
          products: data.products || [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Sorry, I am momentarily offline. Please try again in a second.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {open && (
        <div className="fixed bottom-20 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-[370px] h-[500px] bg-white rounded-2xl shadow-2xl border border-[#ECE9F0] flex flex-col overflow-hidden">
          <div className="bg-[#2D0A4E] text-white px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-amber-300" />
              </div>
              <div>
                <p className="text-sm font-bold leading-tight">{config.assistantName} · AI Assistant</p>
                <p className="text-[10px] text-purple-200">{config.shortName} Support</p>
              </div>
            </div>
            <button onClick={() => setOpen(false)} aria-label="Close chat" className="p-1 hover:bg-white/10 rounded-lg cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#FAF9FC]">
            {messages.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                    m.role === 'user'
                      ? 'bg-[#2D0A4E] text-white rounded-br-sm'
                      : 'bg-white border border-[#ECE9F0] text-[#16131A] rounded-bl-sm'
                  }`}
                >
                  {m.content}
                </div>
                {m.products?.length > 0 && (
                  <div className="mt-2 grid grid-cols-2 gap-2 w-full max-w-[95%]">
                    {m.products.slice(0, 4).map((p) => (
                      <Link
                        key={p.id}
                        to={`/product/${p.id}`}
                        onClick={() => setOpen(false)}
                        className="bg-white border border-[#ECE9F0] rounded-lg p-2 hover:border-[#2D0A4E]/40 transition-colors"
                      >
                        <p className="text-[11px] font-semibold text-[#16131A] truncate">{p.title}</p>
                        <p className="text-[11px] font-bold text-[#2D0A4E]">{formatINR(p.final_price || p.price)}</p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && suggestions.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {suggestions.slice(0, 4).map((q) => (
                  <button
                    key={q}
                    onClick={() => sendMessage(q)}
                    className="text-[11px] bg-white border border-[#2D0A4E]/20 text-[#2D0A4E] px-2.5 py-1 rounded-full hover:bg-[#F3EBF9] cursor-pointer"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-[#6B6478] px-2">
                <div className="snnx-spinner !w-4 !h-4" />
                Thinking...
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => { e.preventDefault(); sendMessage(); }}
            className="p-2.5 bg-white border-t border-[#ECE9F0] flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about products, deals, orders..."
              className="flex-1 h-9 px-3 rounded-full bg-[#F4F2F7] text-xs outline-none focus:ring-2 focus:ring-[#2D0A4E]/20"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="w-9 h-9 rounded-full bg-[#2D0A4E] disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
              aria-label="Send message"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Open shopping assistant"
        className="fixed bottom-5 right-4 sm:right-6 z-50 h-12 px-4 rounded-full bg-[#2D0A4E] hover:bg-[#3E1268] text-white shadow-xl flex items-center gap-2 text-xs font-bold transition-transform hover:scale-105 cursor-pointer"
      >
        <MessageCircle className="w-5 h-5" />
        <span className="hidden sm:inline">Ask {config.assistantName}</span>
      </button>
    </>
  );
}
