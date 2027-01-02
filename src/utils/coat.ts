/** Fellfarben zur Auswahl. Gespeichert wird der Name im Feld "color" des Pferdes. */
export const COATS = [
  { name: 'Fuchs', background: '#A5532C', foreground: '#FFE9DA', match: /fuchs/i },
  { name: 'Dunkelbrauner', background: '#38261E', foreground: '#EBD9CC', match: /(dunkel|schwarz)braun/i },
  { name: 'Brauner', background: '#6B4226', foreground: '#FBE6D4', match: /braun/i },
  { name: 'Rappe', background: '#2A2B30', foreground: '#E6E7EC', match: /rapp|schwarz/i },
  { name: 'Schimmel', background: '#D5D8DB', foreground: '#3B4147', match: /schimmel|grau|weiß/i },
  { name: 'Falbe', background: '#C39A5C', foreground: '#33240E', match: /falb/i },
  { name: 'Palomino', background: '#E6C27A', foreground: '#4A3208', match: /palomino|isabell/i },
  { name: 'Schecke', background: 'linear-gradient(125deg, #8A5A3C 0 48%, #F1E9E0 48% 100%)', foreground: '#2B1A10', match: /scheck|tobiano|overo/i }
];

// Schecken zuerst: "Braunschecke" ist ein Schecke, kein Brauner
const ORDER = [...COATS].sort((a, b) => Number(b.name === 'Schecke') - Number(a.name === 'Schecke'));

export const findCoat = (color?: string) => (color ? ORDER.find((coat) => coat.match.test(color)) : undefined);
