import { Bell, Building2, Calendar, Home, Settings, Users } from 'lucide-react';
import { Logo } from '../common/Logo';

export const TIP_URL = 'https://www.paypal.com/donate/?hosted_button_id=JKX4EXHPXZETW';

export const NAV = {
  home: { icon: Home, label: 'Start', to: '/dashboard', exact: true },
  facilities: { icon: Building2, label: 'Anlagen', to: '/dashboard/facilities' },
  bookings: { icon: Calendar, label: 'Kalender', to: '/dashboard/bookings' },
  horses: { icon: Logo, label: 'Pferde', to: '/dashboard/horses' },
  members: { icon: Users, label: 'Mitglieder', to: '/dashboard/members' },
  notifications: { icon: Bell, label: 'Meldungen', to: '/dashboard/notifications' },
  settings: { icon: Settings, label: 'Einstellungen', to: '/dashboard/settings' }
};
