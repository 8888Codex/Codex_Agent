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
import { Textarea } from '@/components/ui/textarea';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useState } from 'react';
import { showError, showSuccess } from '@/utils/toast';

const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
const ACCEPTED_FILE_TYPES = [
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/json',
];

const uploadSchema = z.object({
  name: z.string().min(3, 'O nome deve ter pelo menos 3 caracteres'),
  description: z.string().optional(),
  file: z
    .any()
    .refine((files) => files?.length == 1, 'O arquivo é obrigatório.')
    .refine(
      (files) => files?.[0]?.size <= MAX_FILE_SIZE,
      `O tamanho máximo do arquivo é 50MB.`
    )
    .refine(
      (files) => ACCEPTED_FILE_TYPES.includes(files?.[0]?.type),
      'São aceitos arquivos .pdf, .txt, .csv, .docx e .json.'
    ),
});

type UploadFormValues = z.infer<typeof uploadSchema>;

interface UploadDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onUploadSuccess: () => void;
}

export const UploadDialog = ({
  isOpen,
  onOpenChange,
  onUploadSuccess,
}: UploadDialogProps) => {
  const { user } = useAuth();
  const [isUploading, setUploading] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors },
    reset,
  } = useForm<UploadFormValues>({
    resolver: zodResolver(uploadSchema),
  });

  const onSubmit = async (data: UploadFormValues) => {
    if (!user) {
      showError('Você precisa estar logado para enviar arquivos.');
      return;
    }

    setUploading(true);
    const file = data.file[0];
    const filePath = `${user.id}/${file.name}`;

    const { error: uploadError } = await supabase.storage
      .from('knowledge_files')
      .upload(filePath, file);

    if (uploadError) {
      showError(`Falha no envio: ${uploadError.message}`);
      setUploading(false);
      return;
    }

    const { data: insertedData, error: dbError } = await supabase
      .from('knowledge_bases')
      .insert({
        user_id: user.id,
        name: data.name,
        description: data.description,
        file_name: file.name,
        storage_object_path: filePath,
      })
      .select()
      .single();

    if (dbError) {
      showError(`Falha ao salvar registro: ${dbError.message}`);
      await supabase.storage.from('knowledge_files').remove([filePath]);
    } else {
      showSuccess('Arquivo enviado! Iniciando processamento...');
      
      // Trigger the processing function
      const { error: functionError } = await supabase.functions.invoke('process-document', {
        body: { knowledgeBaseId: insertedData.id },
      });

      if (functionError) {
        showError(`Falha ao iniciar o processamento: ${functionError.message}`);
      } else {
        showSuccess('Processamento iniciado em segundo plano.');
      }

      onUploadSuccess();
      reset();
      onOpenChange(false);
    }

    setUploading(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enviar um Novo Documento</DialogTitle>
          <DialogDescription>
            Adicione um novo documento à sua base de conhecimento. Ele será usado por seus agentes de IA.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="name">Nome</Label>
            <Input id="name" {...register('name')} />
            {errors.name && (
              <p className="text-red-500 text-sm mt-1">{errors.name.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="description">Descrição (Opcional)</Label>
            <Textarea id="description" {...register('description')} />
          </div>
          <div>
            <Label htmlFor="file">Documento</Label>
            <Input id="file" type="file" {...register('file')} />
            {errors.file && (
              <p className="text-red-500 text-sm mt-1">
                {errors.file.message as string}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isUploading}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isUploading}>
              {isUploading ? 'Enviando...' : 'Enviar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};