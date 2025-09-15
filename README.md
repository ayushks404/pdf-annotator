# PDF Annotator — Full Stack Application

## Overview of Architecture and Features

This is a full-stack PDF annotation tool with:

- **User Authentication** (JWT-based login system)  
- **PDF Upload & Local Storage** on the server filesystem  
- **PDF Viewing & Highlighting** in the browser  
- **Highlight Persistence & Restoration** tied to PDF UUIDs  
- **User Dashboard/Library** where each user only sees their own PDFs  
- **File Management**: Open, Rename (inline rename persisted to backend), and Delete  

### Architecture
- **Frontend**: React (Vite) + React Router + Axios  
- **Backend**: Node.js + Express + MongoDB + Mongoose  
- **Auth**: JWT (JSON Web Token)  
- **Storage**: Local filesystem for PDFs, MongoDB for metadata & highlights  

---

## Setup Instructions

### 1. Clone the repository
```bash
git clone https://github.com/YOUR_USERNAME/pdf-annotator.git
cd pdf-annotator
```

### 2. Backend Setup
```bash
cd pdf-annotator-backend
npm install
```

Create a `.env` file (see sample below).

Start MongoDB locally or use MongoDB Atlas.

### 3. Sample .env Configurations

**Backend (pdf-annotator-backend/.env)**
```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/pdf-annotator
JWT_SECRET=replace_with_secure_secret
UPLOAD_DIR=./uploads
```

**Run backend:**
```bash
npm run dev
```

### 4. Frontend Setup
```bash
cd ../pdf-annotator-frontend
npm install
```

Create a `.env` file (see sample below).

**Frontend (pdf-annotator-frontend/.env)**
```env
VITE_API_URL=http://localhost:5000
```

**Run frontend:**
```bash
npm run dev
```

Default frontend runs at http://localhost:5173

## Features

- 📝 **PDF Annotation**: Highlight and annotate PDF documents
- 👤 **User Authentication**: Secure JWT-based login system
- 📁 **Personal Library**: Each user has their own PDF collection
- 💾 **Persistent Storage**: Highlights and annotations are saved and restored
- ✏️ **File Management**: Rename, delete, and organize your PDFs
- 🔒 **Secure**: User-specific access to documents and annotations

## Tech Stack

### Frontend
- React 18
- Vite
- React Router
- Axios

### Backend
- Node.js
- Express.js
- MongoDB
- Mongoose
- JWT Authentication