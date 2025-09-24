import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

const Index = () => {
  const { session, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!loading && !session) {
      navigate('/login');
    }
  }, [session, loading, navigate]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate('/login');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Loading...</p>
      </div>
    );
  }

  if (!session) {
    return null; // or a loading spinner, this prevents flicker
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto p-8">
        <header className="flex justify-between items-center pb-6 border-b">
          <h1 className="text-3xl font-bold">Welcome to InternalAI Agents</h1>
          <Button onClick={handleLogout}>Logout</Button>
        </header>
        <main className="mt-8">
          <p className="text-lg text-gray-700">
            This is your main dashboard. From here, you will be able to manage your AI agents, knowledge bases, and more.
          </p>
          {/* Future components will go here */}
        </main>
      </div>
    </div>
  );
};

export default Index;