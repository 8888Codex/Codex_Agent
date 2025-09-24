import { useEffect, useState, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { UploadDialog } from '@/components/UploadDialog';
import { AddYoutubeDialog } from '@/components/knowledge/AddYoutubeDialog';
import { FilePlus2, Trash2, Youtube, ArrowLeft, FileText, CheckCircle2, XCircle, Loader2, HelpCircle } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { Link, useNavigate } from 'react-router-dom';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

type KnowledgeBase = {
  id: string;
  name: string;
  file_name: string | null;
  created_at: string;
  source_type: 'file' | 'youtube';
  status: 'pending' | 'processing' | 'completed' | 'failed';
  error_message: string | null;
};

const StatusIndicator = ({ status, errorMessage }: { status: KnowledgeBase['status'], errorMessage: string | null }) => {
  switch (status) {
    case 'pending':
      return <div className="flex items-center gap-2 text-gray-500"><Loader2 className="h-4 w-4 animate-spin" /> Pendente</div>;
    case 'processing':
      return <div className="flex items-center gap-2 text-blue-500"><Loader2 className="h-4 w-4 animate-spin" /> Processando</div>;
    case 'completed':
      return <div className="flex items-center gap-2 text-green-500"><CheckCircle2 className="h-4 w-4" /> Concluído</div>;
    case 'failed':
      return (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <div className="flex items-center gap-2 text-red-500 cursor-pointer">
                <XCircle className="h-4 w-4" /> Falhou
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p className="max-w-xs">{errorMessage || 'Ocorreu um erro desconhecido.'}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      );
    default:
      return <div className="flex items-center gap-2 text-gray-500"><HelpCircle className="h-4 w-4" /> Desconhecido</div>;
  }
};

const KnowledgeBase = () => {
  const { session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUploadOpen, setUploadOpen] = useState(false);
  const [isYoutubeOpen, setYoutubeOpen] = useState(false);
  const pollingRef = useRef<number | null>(null);

  const fetchKnowledgeBases = async () => {
    if (!session) return;
    const { data, error } = await supabase
      .from('knowledge_bases')
      .select('id, name, file_name, created_at, source_type, status, error_message')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching knowledge bases:', error);
      showError('Falha ao buscar bases de conhecimento.');
    } else {
      const bases = data as KnowledgeBase[];
      setKnowledgeBases(bases);
      // Se algum item ainda estiver sendo processado, continue verificando
      if (bases.some(kb => kb.status === 'pending' || kb.status === 'processing')) {
        if (pollingRef.current) clearTimeout(pollingRef.current);
        pollingRef.current = window.setTimeout(fetchKnowledgeBases, 5000);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!authLoading && !session) {
      navigate('/login');
    }
    if (session) {
      setLoading(true);
      fetchKnowledgeBases();
    }
    // Limpa o timeout quando o componente é desmontado
    return () => {
      if (pollingRef.current) clearTimeout(pollingRef.current);
    };
  }, [session, authLoading, navigate]);

  const handleDelete = async (kb: KnowledgeBase) => {
    if (!window.confirm(`Tem certeza que deseja excluir "${kb.name}"?`)) return;

    if (kb.source_type === 'file' && kb.file_name) {
      const { error: storageError } = await supabase.storage
        .from('knowledge_files')
        .remove([`${session?.user.id}/${kb.file_name}`]);
      if (storageError) {
        showError(`Falha ao excluir o arquivo: ${storageError.message}`);
        return;
      }
    }

    const { error: dbError } = await supabase.from('knowledge_bases').delete().eq('id', kb.id);
    if (dbError) {
      showError(`Falha ao excluir o registro: ${dbError.message}`);
    } else {
      showSuccess('Base de conhecimento excluída com sucesso.');
      setKnowledgeBases(prev => prev.filter(item => item.id !== kb.id));
    }
  };

  if (authLoading || loading) {
    return <div className="min-h-screen flex items-center justify-center"><p>Carregando...</p></div>;
  }

  return (
    <div className="max-w-7xl mx-auto p-8">
      <header className="flex justify-between items-center pb-6 border-b">
        <div className="flex items-center gap-4">
          <Link to="/"><Button variant="outline" size="icon"><ArrowLeft className="h-4 w-4" /></Button></Link>
          <h1 className="text-3xl font-bold">Bases de Conhecimento</h1>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setYoutubeOpen(true)} variant="outline"><Youtube className="mr-2 h-4 w-4" /> Adicionar Vídeo do YouTube</Button>
          <Button onClick={() => setUploadOpen(true)}><FilePlus2 className="mr-2 h-4 w-4" /> Enviar Documento</Button>
        </div>
      </header>
      <main className="mt-8">
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Fonte</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Criado em</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {knowledgeBases.length > 0 ? (
                knowledgeBases.map((kb) => (
                  <TableRow key={kb.id}>
                    <TableCell className="font-medium">{kb.name}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {kb.source_type === 'youtube' ? <Youtube className="h-4 w-4 text-red-600" /> : <FileText className="h-4 w-4" />}
                        {kb.source_type === 'youtube' ? 'YouTube' : (kb.file_name || 'Arquivo')}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusIndicator status={kb.status} errorMessage={kb.error_message} />
                    </TableCell>
                    <TableCell>{new Date(kb.created_at).toLocaleDateString()}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => handleDelete(kb)}><Trash2 className="h-4 w-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow><TableCell colSpan={5} className="text-center">Nenhuma base de conhecimento encontrada.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </main>
      <UploadDialog isOpen={isUploadOpen} onOpenChange={setUploadOpen} onUploadSuccess={fetchKnowledgeBases} />
      <AddYoutubeDialog isOpen={isYoutubeOpen} onOpenChange={setYoutubeOpen} onSuccess={fetchKnowledgeBases} />
    </div>
  );
};

export default KnowledgeBase;