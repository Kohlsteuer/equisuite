rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Funktion zur Überprüfung, ob der Benutzer authentifiziert ist
    function isAuthenticated() {
      return request.auth != null;
    }
    
    // Funktion zur Überprüfung, ob die E-Mail des Benutzers verifiziert ist
    function isEmailVerified() {
      return request.auth.token.email_verified == true;
    }
    
    // Funktion zur Überprüfung, ob der Benutzer authentifiziert und verifiziert ist
    function isAuthenticatedAndVerified() {
      return isAuthenticated() && isEmailVerified();
    }
    
    // Funktion zum Abrufen der Benutzerdaten aus der Firestore-Datenbank
    function getUser() {
      return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
    }
    
    // Funktion zur Überprüfung, ob der Benutzer genehmigt ist und die Nutzungsbedingungen akzeptiert hat
    function isApproved() {
      return isAuthenticatedAndVerified() && 
             exists(/databases/$(database)/documents/users/$(request.auth.uid)) &&
             getUser().approved == true &&
             getUser().termsAccepted == true;
    }
    
    // Funktion zur Überprüfung, ob der Benutzer ein Manager ist und alle erforderlichen Bedingungen erfüllt
    function isManager() {
      return isAuthenticatedAndVerified() && 
             exists(/databases/$(database)/documents/users/$(request.auth.uid)) &&
             getUser().role == 'manager' &&
             getUser().approved == true &&
             getUser().termsAccepted == true;
    }

    // Funktion zur Überprüfung des Zugriffs auf ein Pferd
    function hasHorseAccess(horseId) {
      let horseData = get(/databases/$(database)/documents/horses/$(horseId)).data;
      let isOwner = horseData.owner.id == request.auth.uid;
      let isApprovedCoRider = horseData.coRiders != null && 
                               horseData.coRiders[request.auth.uid] != null && 
                               horseData.coRiders[request.auth.uid].status == 'approved';
      return isOwner || isApprovedCoRider || isManager();
    }

    // Benachrichtigungen Sammlung
    match /notifications/{notificationId} {
      allow read: if isAuthenticatedAndVerified() && 
                  (resource.data.recipientId == request.auth.uid || isManager());
      
      allow create: if isAuthenticatedAndVerified();
      
      allow update: if isAuthenticatedAndVerified() && (
                    resource.data.recipientId == request.auth.uid ||
                    isManager()
                  ) && (
                    request.resource.data.diff(resource.data).affectedKeys().hasOnly(['readAt']) ||
                    isManager()
                  );
      
      allow delete: if isManager();
    }

    // Features Einstellungen
    match /settings/features {
      allow read: if true;  // Jeder darf Features lesen
      allow write: if isManager();  // Nur Manager dürfen Features schreiben
    }

    // Allgemeine Einstellungen
    match /settings/{settingId} {
      allow read: if isAuthenticatedAndVerified();
      allow write: if isManager();
    }

    // News Sammlung
    match /news/{newsId} {
      allow read: if isAuthenticatedAndVerified();
      allow create, update, delete: if isManager();
    }

    // Benutzer Sammlung
    match /users/{userId} {
      allow read: if isAuthenticatedAndVerified();
      allow create: if true;  // Registrierung ist öffentlich
      
      // Benutzer dürfen ihre eigenen Daten aktualisieren, wenn sie authentifiziert und verifiziert sind
      allow update: if isManager() || (isAuthenticatedAndVerified() && request.auth.uid == userId);
      
      allow delete: if isManager();
    }

    // Einrichtungen Sammlung
    match /facilities/{facilityId} {
      allow read: if isAuthenticatedAndVerified();
      allow write: if isManager();
    }
    
    // Buchungen Sammlung
    match /bookings/{bookingId} {
      allow read: if isAuthenticatedAndVerified();
      
      allow create: if isApproved() && 
                    (hasHorseAccess(request.resource.data.horseId) || isManager()) &&
                    exists(/databases/$(database)/documents/facilities/$(request.resource.data.facilityId));
      
      allow update, delete: if isAuthenticatedAndVerified() && (
                              resource.data.userId == request.auth.uid ||
                              hasHorseAccess(resource.data.horseId) ||
                              isManager()
                            );
    }
    
    // Pferde Sammlung
    match /horses/{horseId} {
      allow read: if isAuthenticatedAndVerified();
      
      allow create: if isApproved();
      
      allow update: if isAuthenticatedAndVerified() && (
                        resource.data.owner.id == request.auth.uid ||
                        isManager() ||
                        (
                          request.resource.data.diff(resource.data).affectedKeys().hasOnly(['coRiders']) &&
                          (!('coRiders' in resource.data) ||
                           !resource.data.coRiders.keys().hasAll([request.auth.uid]) ||
                           (
                             resource.data.owner.id == request.auth.uid ||
                             isManager()
                           )
                          )
                        )
                      );
      
      allow delete: if isApproved() && (
                        resource.data.owner.id == request.auth.uid || 
                        isManager()
                      );
    }

    // Weitere Sammlungen können hier entsprechend angepasst werden
  }
}
