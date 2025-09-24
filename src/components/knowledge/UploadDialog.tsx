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
  name: z.string().min(3, 'Name must be at least 3 characters'),
  description: z.string().optional(),
  file: z
    .any()
    .refine((files) => files?.length == 1, 'File is required.')
    .refine(
      (files) => files?.[0]?.size <= MAX_FILE_SIZE,
      `Max file size is 50MB.`
    )
    .refine(
      (files) => ACCEPTED_FILE_TYPES.includes(files?.[0]?.type),
      '.pdf, .txt, .csv, .docx, and .json files are accepted.'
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
      showError('You must be logged in to upload files.');
      return;
    }

    setUploading(true);
    const file = data.file[0];
    const filePath = `${user.id}/${file.name}`;

    const { error: uploadError } = await supabase.storage
      .from('knowledge_files')
      .upload(filePath, file);

    if (uploadError) {
      showError(`Upload failed: ${uploadError.message}`);
      setUploading(false);
      return;
    }

    const { error: dbError } = await supabase.from('knowledge_bases').insert({
      user_id: user.id,
      name: data.name,
      description: data.description,
      file_name: file.name,
      storage_object_path: filePath,
    });

    if (dbError) {
      showError(`Failed to save record: ${dbError.message}`);
      // Clean up uploaded file if db insert fails
      await supabase.storage.from('knowledge_files').remove([filePath]);
    } else {
      showSuccess('File uploaded successfully!');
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
          <DialogTitle>Upload a New Document</DialogTitle>
          <DialogDescription>
            Add a new document to your knowledge base. This will be used by your
            AI agents.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="name">Name</Label>
            <Input id="name" {...register('name')} />
            {errors.name && (
              <p className="text-red-500 text-sm mt-1">{errors.name.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="description">Description (Optional)</Label>
            <Textarea id="description" {...register('description')} />
          </div>
          <div>
            <Label htmlFor="file">Document</Label>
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
              Cancel
            </Button>
            <Button type="submit" disabled={isUploading}>
              {isUploading ? 'Uploading...' : 'Upload'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};