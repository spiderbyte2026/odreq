// Import the functions you need from the SDKs you need
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js";

// TODO: Replace with your app's Firebase project configuration
// Note: These are placeholders. The app has a fallback "Demo Mode" for testing without keys.
const firebaseConfig = {
  apiKey: "AIzaSyACiDSZakxTvTVahJISWvcfbaksPSLTfCo",
  authDomain: "odrequest-d7872.firebaseapp.com",
  projectId: "odrequest-d7872",
  storageBucket: "odrequest-d7872.firebasestorage.app",
  messagingSenderId: "968122405490",
  appId: "1:968122405490:web:83f51ae408c05578a028eb",
  measurementId: "G-R51M8FN6BQ"
};

let app, auth, db, storage;
let isFirebaseInitialized = false;

try {
    // Only initialize if keys are somewhat replaced (very basic check)
    if (firebaseConfig.apiKey !== "YOUR_API_KEY") {
        app = initializeApp(firebaseConfig);
        auth = getAuth(app);
        db = getFirestore(app);
        storage = getStorage(app);
        isFirebaseInitialized = true;
        console.log("Firebase initialized successfully");
    } else {
        console.warn("Firebase config is missing. App is running in Demo Mode.");
    }
} catch (error) {
    console.error("Firebase initialization error:", error);
}

export { auth, db, storage, isFirebaseInitialized };
