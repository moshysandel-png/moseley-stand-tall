import { app as firebaseApp } from "./firebase-config.js";
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

const auth = getAuth(firebaseApp);
const form = document.querySelector("#signin-form");
const emailInput = document.querySelector("#auth-email");
const passwordInput = document.querySelector("#auth-password");
const errorEl = document.querySelector("#auth-error");
const submitBtn = document.querySelector("#auth-submit");
const toggleBtn = document.querySelector("#auth-toggle");
const titleEl = document.querySelector("#auth-title");
const leadEl = document.querySelector("#auth-lead");
const emailLabel = document.querySelector("#account-email");
const signOutBtn = document.querySelector("#sign-out");

let mode = "sign-in";
let busy = false;

const MESSAGES = {
  "auth/invalid-email": "That email doesn't look right.",
  "auth/missing-email": "Enter your email.",
  "auth/missing-password": "Enter your password.",
  "auth/wrong-password": "Wrong password. Try again.",
  "auth/user-not-found": "No account for that email yet. Create one instead.",
  "auth/invalid-credential": "Wrong password, or no account with that email.",
  "auth/invalid-login-credentials": "Wrong password, or no account with that email.",
  "auth/email-already-in-use": "That email already has an account. Sign in instead.",
  "auth/weak-password": "Use at least 6 characters.",
  "auth/too-many-requests": "Too many tries. Wait a minute and try again.",
  "auth/network-request-failed": "Can't reach sign-in right now. Check your connection.",
  "auth/operation-not-allowed": "Email sign-in isn't turned on yet.",
};

function showError(message) {
  errorEl.hidden = !message;
  errorEl.textContent = message || "";
}

function friendlyError(error) {
  const code = error && error.code;
  if (code && MESSAGES[code]) return MESSAGES[code];
  return "Something went wrong. Try again.";
}

function emailOk(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function setMode(next) {
  mode = next;
  const creating = mode === "create";
  titleEl.textContent = creating ? "Create account" : "Sign in";
  leadEl.textContent = creating
    ? "Pick an email and a password of at least 6 characters."
    : "Use your email to open your sessions.";
  submitBtn.textContent = creating ? "Create account" : "Sign in";
  toggleBtn.textContent = creating ? "Sign in instead" : "Create account";
  passwordInput.autocomplete = creating ? "new-password" : "current-password";
  showError("");
}

function paintUser(user) {
  document.body.classList.remove("auth-pending");
  document.body.classList.toggle("signed-in", Boolean(user));
  emailLabel.textContent = user && user.email ? user.email : "";
}

toggleBtn.addEventListener("click", () => {
  setMode(mode === "sign-in" ? "create" : "sign-in");
  emailInput.focus();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  const email = emailInput.value.trim();
  const password = passwordInput.value;
  if (!email) {
    showError("Enter your email.");
    emailInput.focus();
    return;
  }
  if (!emailOk(email)) {
    showError("That email doesn't look right.");
    emailInput.focus();
    return;
  }
  if (!password) {
    showError("Enter your password.");
    passwordInput.focus();
    return;
  }
  if (mode === "create" && password.length < 6) {
    showError("Use at least 6 characters.");
    passwordInput.focus();
    return;
  }
  busy = true;
  submitBtn.disabled = true;
  showError("");
  try {
    if (mode === "create") await createUserWithEmailAndPassword(auth, email, password);
    else await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    showError(friendlyError(error));
  } finally {
    busy = false;
    submitBtn.disabled = false;
    submitBtn.textContent = mode === "create" ? "Create account" : "Sign in";
  }
});

signOutBtn.addEventListener("click", async () => {
  showError("");
  try {
    await signOut(auth);
  } catch (error) {
    showError(friendlyError(error));
  }
});

onAuthStateChanged(auth, paintUser);
