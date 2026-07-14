const { initializeApp } = require("firebase/app");
const { getFirestore, collection, getDocs, query, orderBy, limit } = require("firebase/firestore");
require("dotenv").config();

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function runCheck() {
  console.log("=== LATEST 5 DRIVER APPLICATIONS ===");
  try {
    const q = query(collection(db, "driver_applications"), orderBy("appliedAtIso", "desc"), limit(5));
    const snap = await getDocs(q);
    snap.forEach(doc => {
      console.log(`DocID: ${doc.id}`);
      console.log(`  Name: ${doc.data().name}`);
      console.log(`  Email: ${doc.data().email}`);
      console.log(`  Status: ${doc.data().status}`);
      console.log(`  Applied At: ${doc.data().appliedAtIso}`);
      console.log(`  Approved At: ${doc.data().approvedAtIso}`);
      console.log(`  UID: ${doc.data().uid}`);
      console.log("------------------------");
    });
  } catch (err) {
    console.error("Failed to query driver_applications:", err.message);
  }

  console.log("\n=== LATEST 5 MAIL ENTRIES ===");
  try {
    // Note: the mail collection might not have appliedAtIso, so we print all docs up to 10
    const q = query(collection(db, "mail"), limit(10));
    const snap = await getDocs(q);
    snap.forEach(doc => {
      console.log(`DocID: ${doc.id}`);
      console.log(`  To: ${doc.data().to}`);
      console.log(`  Subject: ${doc.data().message?.subject}`);
      console.log(`  HTML Snippet: ${doc.data().message?.html?.substring(0, 100)}...`);
      console.log(`  Delivery Status:`, doc.data().delivery);
      console.log("------------------------");
    });
  } catch (err) {
    console.error("Failed to query mail:", err.message);
  }
}

runCheck();
