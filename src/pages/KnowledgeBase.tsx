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
import { FilePlus2, Trash2 } from 'lucide-react';
import { showError, showSuccess } from '@/utils/toast';
import { useNavigate } from 'react-router-dom';

type KnowledgeBase = {
  id: string;
  name: string;
  file_name: string;
  created_at: string;
};

const KnowledgeBase = () => {
  const { session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [knowledgeBases, setKnowledgeBases] = useState<KnowledgeBase[]>([]);
  const [loading, setLoading] = useState(true);
  const [isUploadOpen, setUploadOpen] = useState(false);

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
      .select('id, name, file_name, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching knowledge bases:', error);
      showError('Failed to fetch knowledge bases.');
    } else {
      setKnowledgeBases(data);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchKnowledgeBases();
  }, [session]);

  const handleDelete = async (kb: KnowledgeBase) => {
    if (!window.confirm(`Are you sure you want to delete "${kb.name}"?`)) return;

    // First, delete the file from storage
    const { error: storageError } = await supabase.storage
      .from('knowledge_files')
      .remove([`${session?.user.id}/${kb.file_name}`]);

    if (storageError) {
      showError(`Failed to delete file: ${storageError.message}`);
      return;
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
        <h1 className="text-3xl font-bold">Knowledge Bases</h1>
        <Button onClick={() => setUploadOpen(true)}>
          <FilePlus2 className="mr-2 h-4 w-4" /> Upload Document
        </Button>
      </header>
      <main className="mt-8">
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>File Name</TableHead>
                <TableHead>Created At</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {knowledgeBases.length > 0 ? (
                knowledgeBases.map((kb) => (
                  <TableRow key={kb.id}>
                    <TableCell className="font-medium">{kb.name}</TableCell>
                    <TableCell>{kb.file_name}</TableCell>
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
                  <TableCell colSpan={4} className="text-center">
                    No knowledge bases found. Upload your first document!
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
    </div>
  );
};

export default KnowledgeBase;