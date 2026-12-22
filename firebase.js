
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyC67FlNOpDNFnA-shNHsXuwoI9CPV5ZXf0",
  authDomain: "baby-b4032.firebaseapp.com",
  projectId: "baby-b4032",
  storageBucket: "baby-b4032.firebasestorage.app",
  messagingSenderId: "724571021433",
  appId: "1:724571021433:web:0ae617463e101f591c74a8",
  measurementId: "G-1V4J45G6WJ"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);