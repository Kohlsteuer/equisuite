import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

export const useSignOut = () => {
  const { signOut } = useAuth();
  const navigate = useNavigate();

  return async () => {
    try {
      await signOut();
      navigate('/', { replace: true });
    } catch (error) {
      console.error('Fehler beim Abmelden:', error);
    }
  };
};
