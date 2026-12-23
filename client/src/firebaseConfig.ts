// 把 Firebase 主控台 →「專案設定」→「你的應用程式」→ 網頁應用程式的設定貼到這裡。
// 這些值本來就會出現在前端，不是機密；安全性由 database.rules.json 控制。
// databaseURL 一定要填（Realtime Database 建立後才會有）。
export const firebaseConfig = {
  apiKey: 'AIzaSyCwh0u4isRqsyr7nUU-Lkbv2xvjrKSXr58',
  authDomain: 'wallgo2-80577.firebaseapp.com',
  databaseURL: 'https://wallgo2-80577-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'wallgo2-80577',
  storageBucket: 'wallgo2-80577.firebasestorage.app',
  messagingSenderId: '991564746291',
  appId: '1:991564746291:web:a0783170b4064d9bd1dd46',
};

export const isConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.databaseURL);
