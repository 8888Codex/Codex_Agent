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
  name: z.string().min(3, 'Name must be at least 3 characters'),
  url: z.string().url('Please enter a valid URL').refine(
    (val) => val.includes('youtube.com') || val.includes('youtu.be'),
    'Please enter a valid YouTube URL'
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
      showError('You must be logged in.');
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
        showError(`Failed to process video: ${functionError.message}`);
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
      showError(`Failed to save record: ${dbError.message}`);
    } else {
      showSuccess('YouTube video added successfully!');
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
          <DialogTitle>Add YouTube Video</DialogTitle>
          <DialogDescription>
            Enter the URL of a YouTube video to use as a knowledge source.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <Label htmlFor="name">Name</Label>
            <Input id="name" {...register('name')} placeholder="e.g., Product Demo Video" />
            {errors.name && (
              <p className="text-red-500 text-sm mt-1">{errors.name.message}</p>
            )}
          </div>
          <div>
            <Label htmlFor="url">YouTube URL</Label>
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
              Cancel
            </Button>
            <Button type="submit" disabled={isProcessing}>
              {isProcessing ? 'Processing...' : 'Add Video'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};