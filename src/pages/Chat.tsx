import { useState, useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ArrowLeft, Send, Plus, MessageSquare, Trash2, FileText, Youtube } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

type Source = {
  name: string;
  type: 'file' | 'youtube';
  url?: string;
};

type Message = {
  id?: string;
  content: string;
  sender: 'user' | 'ai';
  sources?: Source[];
};

type Conversation = {
  id: string;
  title: string | null;
  created_at: string;
};

const Chat = () => {
  const { user, session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!authLoading && !session) {
      navigate('/login');
    }
  }, [session, authLoading, navigate]);

  const fetchConversations = async () => {
    if (!user) return;
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) console.error('Error fetching conversations:', error);
    else setConversations(data || []);
  };

  useEffect(() => {
    if (user) {
      fetchConversations();
    }
  }, [user]);

  useEffect(() => {
    const fetchMessages = async () => {
      if (!activeConversationId) {
        setMessages([]);
        return;
      }
      const { data, error } = await supabase
        .from('messages')
        .select('*, metadata')
        .eq('conversation_id', activeConversationId)
        .order('created_at', { ascending: true });
      
      if (error) {
        console.error('Error fetching messages:', error);
      } else {
        setMessages(data.map(m => ({ 
          id: m.id, 
          content: m.content, 
          sender: m.sender as 'user' | 'ai',
          sources: m.metadata?.sources 
        })));
      }
    };
    fetchMessages();
  }, [activeConversationId]);
  
  useEffect(() => {
    if (scrollAreaRef.current) {
      scrollAreaRef.current.scrollTo({ top: scrollAreaRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [messages]);

  const handleNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
  };

  const handleDeleteConversation = async (conversationId: string) => {
    if (!window.confirm("Tem certeza que deseja excluir esta conversa?")) return;
    
    const { error } = await supabase.from('conversations').delete().eq('id', conversationId);
    if (error) {
      console.error("Error deleting conversation:", error);
    } else {
      if (activeConversationId === conversationId) {
        handleNewChat();
      }
      fetchConversations();
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !user) return;

    const userMessage: Message = { content: input, sender: 'user' };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    let currentConversationId = activeConversationId;

    if (!currentConversationId) {
      const firstMessageTitle = input.substring(0, 40) + (input.length > 40 ? '...' : '');
      const { data, error } = await supabase
        .from('conversations')
        .insert({ user_id: user.id, title: firstMessageTitle })
        .select()
        .single();
      
      if (error || !data) {
        console.error('Error creating conversation:', error);
        setIsLoading(false);
        return;
      }
      currentConversationId = data.id;
      setActiveConversationId(currentConversationId);
      fetchConversations();
    }

    await supabase.from('messages').insert({
      conversation_id: currentConversationId,
      sender: 'user',
      content: input,
    });

    const conversationHistory = newMessages.slice(-7, -1);

    try {
      const { data: responseData, error: functionError } = await supabase.functions.invoke('ask-agent', {
        body: { 
          query: input,
          conversationHistory: conversationHistory 
        },
      });

      if (functionError) throw new Error(functionError.message);

      const aiMessage: Message = { 
        content: responseData.answer, 
        sender: 'ai',
        sources: responseData.sources
      };
      setMessages((prev) => [...prev, aiMessage]);

      await supabase.from('messages').insert({
        conversation_id: currentConversationId,
        sender: 'ai',
        content: responseData.answer,
        metadata: { sources: responseData.sources }
      });

    } catch (err: any) {
      const errorMessage: Message = { content: `Erro: ${err.message}`, sender: 'ai' };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  if (authLoading) {
    return <div className="min-h-screen flex items-center justify-center"><p>Carregando...</p></div>;
  }

  return (
    <div className="h-screen flex">
      <aside className="w-1/4 bg-gray-50 border-r flex flex-col p-4">
        <div className="flex items-center justify-between mb-4">
          <Link to="/" className="flex items-center gap-2">
            <Button variant="outline" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <h1 className="text-xl font-bold">Chats</h1>
          </Link>
          <Button size="icon" variant="ghost" onClick={handleNewChat}>
            <Plus className="h-5 w-5" />
          </Button>
        </div>
        <ScrollArea className="flex-grow">
          <div className="space-y-2">
            {conversations.map((conv) => (
              <div
                key={conv.id}
                className={cn(
                  "flex items-center justify-between p-2 rounded-md cursor-pointer hover:bg-gray-200",
                  activeConversationId === conv.id && "bg-gray-200"
                )}
                onClick={() => setActiveConversationId(conv.id)}
              >
                <div className="flex items-center gap-2 truncate">
                  <MessageSquare className="h-4 w-4 flex-shrink-0" />
                  <span className="truncate text-sm">{conv.title || "Novo Chat"}</span>
                </div>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); handleDeleteConversation(conv.id); }}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        </ScrollArea>
      </aside>

      <main className="w-3/4 flex flex-col">
        <div className="flex-grow flex flex-col bg-white overflow-hidden">
          <ScrollArea className="flex-grow p-6" ref={scrollAreaRef}>
            <div className="space-y-6">
              {messages.length > 0 ? (
                messages.map((msg, index) => (
                  <div key={index} className={`flex flex-col ${msg.sender === 'user' ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`prose max-w-2xl p-3 rounded-lg ${
                        msg.sender === 'user'
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted'
                      }`}
                    >
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                    {msg.sender === 'ai' && msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2 flex items-center gap-2 flex-wrap max-w-2xl">
                        {msg.sources.map((source, i) => (
                          <div key={i} className="flex items-center gap-1.5 px-2 py-1 bg-gray-100 rounded-md text-xs text-gray-700 border">
                            {source.type === 'youtube' ? <Youtube className="h-3 w-3 text-red-600" /> : <FileText className="h-3 w-3" />}
                            <span className="truncate">{source.name}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <div className="text-center text-gray-500 pt-20">
                  <MessageSquare className="mx-auto h-12 w-12 mb-4" />
                  <h2 className="text-2xl font-semibold">InternalAI Agents</h2>
                  <p>Selecione uma conversa ou inicie uma nova para começar.</p>
                </div>
              )}
              {isLoading && (
                <div className="flex justify-start">
                  <div className="max-w-lg p-3 rounded-lg bg-muted animate-pulse">
                    <p>Pensando...</p>
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>
          <div className="p-4 border-t bg-white">
            <form onSubmit={handleSendMessage} className="flex gap-2 max-w-3xl mx-auto">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Pergunte algo sobre sua base de conhecimento..."
                disabled={isLoading}
                autoComplete="off"
              />
              <Button type="submit" disabled={isLoading}>
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Chat;