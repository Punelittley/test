import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(express.static(path.join(__dirname, 'public')));

// Редиректы коротких URL на реальные файлы
const pages = ['auth', 'feed', 'profile', 'friends', 'message', 'music', 'channels', 'admin', 'users', 'upload', 'edit_info', 'group_info', 'profile_user', 'create_channel', 'index'];
pages.forEach(page => {
  app.get(`/${page}`, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', `${page}.html`));
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
