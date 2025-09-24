import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { ArrowRight } from 'lucide-react';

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
        <p>Carregando...</p>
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
          <h1 className="text-3xl font-bold">Bem-vindo, {session.user.email}</h1>
          <Button onClick={handleLogout}>Sair</Button>
        </header>
        <main className="mt-8">
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Gerenciar Base de Conhecimento</CardTitle>
                <CardDescription>
                  Faça upload e gerencie os documentos que alimentam seus agentes de IA.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link to="/knowledge-base">
                  <Button variant="outline">
                    Ir para a Base de Conhecimento <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Agentes de IA</CardTitle>
                <CardDescription>
                  Converse com seu agente de IA e teste sua base de conhecimento.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link to="/chat">
                  <Button variant="outline">
                    Ir para o Chat <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>
        </main>
      </div>
    </div>
  );
};

export default Index;