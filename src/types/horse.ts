export interface CoRider {
  id: string;
  email: string;
  name: string;
  status: 'pending' | 'approved' | 'denied';
  requestedAt: Date;
  updatedAt?: Date;
}

export interface Horse {
  id: string;
  name: string;
  breed: string;
  owner: {
    id: string;
    email: string;
    name: string;
  };
  coRiders: { [userId: string]: CoRider };
  dateOfBirth?: string;
  notes?: string;
}