import { useEffect, useState } from 'react';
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
import { FilePlus2, Trash2, Youtube, ArrowLeft, FileText } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { Link, useNavigate } from 'react-router-dom';

type KnowledgeBase = {
  id: string;
  name: string;
  file_name: string | null;
  created_at: string;
  source_type: 'file' | 'youtube';
};

const KnowledgeBase = () => {
  const { session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUploadOpen, setUploadOpen] = useState(false);
  const [isYoutubeOpen, setYoutubeOpen] = useState(false);

  useEffect(() => {
    if (!authLoading && !session) {
      navigate('/login');
    }
  }, [session, authLoading, navigate]);

  const fetchKnowledgeBases = async () => {
    if (!session) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('knowledge_bases')
      .select('id, name, file_name, created_at, source_type')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching knowledge bases:', error);
      showError('Failed to fetch knowledge bases.');
    } else {
      setKnowledgeBases(data as KnowledgeBase[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (session) {
      fetchKnowledgeBases();
    }
  }, [session]);

  const handleDelete = async (kb: KnowledgeBase) => {
    if (!window.confirm(`Are you sure you want to delete "${kb.name}"?`)) return;

    // If it's a file, delete from storage first
    if (kb.source_type === 'file' && kb.file_name) {
      const { error: storageError } = await supabase.storage
        .from('knowledge_files')
        .remove([`${session?.user.id}/${kb.file_name}`]);

      if (storageError) {
        showError(`Failed to delete file: ${storageError.message}`);
        return;
      }
    }

    // Then, delete the record from the database
    const { error: dbError } = await supabase
      .from('knowledge_bases')
      .delete()
      .eq('id', kb.id);

    if (dbError) {
      showError(`Failed to delete record: ${dbError.message}`);
    } else {
      showSuccess('Knowledge base deleted successfully.');
      fetchKnowledgeBases(); // Refresh the list
    }
  };

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Loading...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-8">
      <header className="flex justify-between items-center pb-6 border-b">
        <div className="flex items-center gap-4">
          <Link to="/">
            <Button variant="outline" size="icon">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <h1 className="text-3xl font-bold">Knowledge Bases</h1>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setYoutubeOpen(true)} variant="outline">
            <Youtube className="mr-2 h-4 w-4" /> Add YouTube Video
          </Button>
          <Button onClick={() => setUploadOpen(true)}>
            <FilePlus2 className="mr-2 h-4 w-4" /> Upload Document
          </Button>
        </div>
      </header>
      <main className="mt-8">
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Created At</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {knowledgeBases.length > 0 ? (
                knowledgeBases.map((kb) => (
                  <TableRow key={kb.id}>
                    <TableCell className="font-medium">{kb.name}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {kb.source_type === 'youtube' ? (
                          <><Youtube className="h-4 w-4 text-red-600" /> YouTube</>
                        ) : (
                          <><FileText className="h-4 w-4" /> File</>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{kb.file_name || 'N/A'}</TableCell>
                    <TableCell>
                      {new Date(kb.created_at).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(kb)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={5} className="text-center">
                    No knowledge bases found. Upload a document or add a video!
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </main>
      <UploadDialog
        isOpen={isUploadOpen}
        onOpenChange={setUploadOpen}
        onUploadSuccess={fetchKnowledgeBases}
      />
      <AddYoutubeDialog
        isOpen={isYoutubeOpen}
        onOpenChange={setYoutubeOpen}
        onSuccess={fetchKnowledgeBases}
      />
    </div>
  );
};

export default KnowledgeBase;