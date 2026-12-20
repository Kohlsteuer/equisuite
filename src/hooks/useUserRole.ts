import { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';

interface UserData {
  role: 'rider' | 'co-rider' | 'manager';
  approved: boolean;
  unlimitedAdvanceBooking?: boolean;
}

export const useUserRole = () => {
  const { user } = useAuth();
  const [userData, setUserData] = useState<UserData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchUserRole = async () => {
      if (!user) {
        setUserData(null);
        setLoading(false);
        return;
      }

      try {
        const userDoc = await getDoc(doc(db, 'users', user.uid));
        if (userDoc.exists()) {
          setUserData(userDoc.data() as UserData);
        }
      } catch (error) {
        console.error('Error fetching user role:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchUserRole();
  }, [user]);

  return {
    isManager: userData?.role === 'manager',
    isRider: userData?.role === 'rider',
    isCoRider: userData?.role === 'co-rider',
    isApproved: userData?.approved === true,
    hasUnlimitedAdvanceBooking: userData?.unlimitedAdvanceBooking === true,
    loading
  };
};
