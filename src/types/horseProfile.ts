// Add default values for each section
export const DEFAULT_HORSE_PROFILE = {
  health: {
    diet: {
      feedingSchedule: '',
      specialDiet: '',
      supplements: [],
      restrictions: []
    },
    medicalHistory: [],
    conditions: [],
    lastVetVisit: null,
    nextVetVisit: null
  },
  socialBehavior: {
    temperament: [],
    socialWithHorses: 'good' as const,
    socialWithHumans: 'good' as const,
    handlingNotes: '',
    preferences: [],
    behavioralIssues: []
  },
  care: {
    grooming: {
      frequency: '',
      specialInstructions: '',
      products: []
    },
    shoeing: {
      frequency: '',
      lastDate: null,
      nextDate: null,
      farrier: '',
      specialNeeds: ''
    },
    turnout: {
      schedule: '',
      preferences: '',
      restrictions: ''
    },
    equipment: []
  },
  performance: {
    trainingLevel: '',
    disciplines: [],
    competitions: [],
    goals: [],
    trainer: '',
    trainingSchedule: ''
  },
  emergency: {
    primaryVet: {
      name: '',
      phone: '',
      email: ''
    },
    backupVet: {
      name: '',
      phone: '',
      email: ''
    },
    insurance: {
      provider: '',
      policyNumber: '',
      expiryDate: '',
      coverage: ''
    },
    specialNeeds: [],
    allergies: []
  },
  privacySettings: {
    basicInfo: 'public' as const,
    health: 'private' as const,
    socialBehavior: 'private' as const,
    care: 'private' as const,
    performance: 'public' as const,
    emergency: 'private' as const
  }
};