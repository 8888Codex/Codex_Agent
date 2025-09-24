import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useState } from 'react';
import { showError, showSuccess } from '@/utils/toast';

const youtubeSchema = z.object({
  name: z.string().min(3, 'O nome deve ter pelo menos 3 caracteres'),
  url: z.string().url('Por favor, insira uma URL válida').refine(
    (val) => val.includes('youtube.com') || val.includes('youtu.be'),
    'Por favor, insira uma URL válida do YouTube'
  ),
});

type YoutubeFormValues = z.infer<typeof youtubeSchema>;

interface AddYoutubeDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onSuccess: () => void;
}

export const AddYoutubeDialog = ({
  isOpen,
  onOpenChange,
  onSuccess,
}: AddYoutubeDialogProps) => {
  const { user } = useAuth();
  const [isProcessing, setProcessing] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<YoutubeFormValues>({
    resolver: zodResolver(youtubeSchema),
  });

  const onSubmit = async (data: YoutubeFormValues) => {
    if (!user) {
      showError('Você precisa estar logado.');
      return;
    }

    setProcessing(true);

    // NOTE: We are not using the transcript yet, but this sets up the flow.
    // The next step would be to send this transcript to another function
    // to generate embeddings. For now, we just save the metadata.
    const { error: functionError } = await supabase.functions.invoke('get-youtube-transcript', {
      body: { videoUrl: data.url },
    });

    if (functionError) {
        showError(`Falha ao processar o vídeo: ${functionError.message}`);
        setProcessing(false);
        return;
    }

    const { error: dbError } = await supabase.from('knowledge_bases').insert({
      user_id: user.id,
      name: data.name,
      source_type: 'youtube',
      source_metadata: { url: data.url, title: data.name },
    });

    if (dbError) {
      showError(`Falha ao salvar registro: ${dbError.message}`);
    } else {
      showSuccess('Vídeo do YouTube adicionado com sucesso!');
      onSuccess();
      reset();
      onOpenChange(false);
    }

    setProcessing(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adicionar Vídeo do YouTube</DialogTitle>
          <DialogDescription>
            Insira a URL de um vídeo do YouTube para usar como fonte de conhecimento.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="name">Nome</Label>
            <Input id="name" {...register('name')} placeholder="ex: Vídeo de Demonstração do Produto" />
            {errors.name && (
              <p className="text-red-500 text-sm mt-1">{errors.name.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="url">URL do YouTube</Label>
            <Input id="url" {...register('url')} placeholder="https://www.youtube.com/watch?v=..." />
            {errors.url && (
              <p className="text-red-500 text-sm mt-1">{errors.url.message}</p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isProcessing}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isProcessing}>
              {isProcessing ? 'Processando...' : 'Adicionar Vídeo'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};