// Firebase setup for Moseley Stand Tall
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

const firebaseConfig = {
  apiKey: "AIzaSyD-6Nep5fzvRnjxlH0gOLjhqd6Ba6nAne4",
  authDomain: "stand-tall-ca435.firebaseapp.com",
  projectId: "stand-tall-ca435",
  storageBucket: "stand-tall-ca435.firebasestorage.app",
  messagingSenderId: "187520441023",
  appId: "1:187520441023:web:141993c5550bdbb563040a",
  measurementId: "G-YEM3RTN15Z"
};

export const app = initializeApp(firebaseConfig);
