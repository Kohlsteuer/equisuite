import { Bug, Lightbulb, MessageCircle } from 'lucide-react';

export const KINDS = {
  idea: { label: 'Idee', icon: Lightbulb, question: 'Was würde dir helfen?' },
  bug: { label: 'Fehler', icon: Bug, question: 'Was hat nicht geklappt?' },
  other: { label: 'Sonstiges', icon: MessageCircle, question: 'Was möchtest du loswerden?' }
};
