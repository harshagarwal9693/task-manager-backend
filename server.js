const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const { User, Project, Task } = require('./models');
const { verifyToken, isAdmin } = require('./middleware/auth');

const app = express();
app.use(cors());
app.use(express.json());

mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB Connected"))
  .catch(err => console.log(err));

// --- AUTHENTICATION ROUTES ---
app.post('/api/auth/register', async (req, res) => {
  const { name, email, password, role } = req.body;
  const hashedPassword = await bcrypt.hash(password, 10);
  try {
    const user = await User.create({ name, email, password: hashedPassword, role });
    res.status(201).json({ message: "User created successfully" });
  } catch (err) {
    res.status(400).json({ error: "Email already exists" });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(400).json({ error: "Invalid credentials" });
  }
  const token = jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1d' });
  res.json({ token, user: { id: user._id, name: user.name, role: user.role } });
});

// --- PROJECT ROUTES ---
app.post('/api/projects', verifyToken, isAdmin, async (req, res) => {
  const project = await Project.create(req.body);
  res.status(201).json(project);
});

app.get('/api/projects', verifyToken, async (req, res) => {
  const projects = await Project.find();
  res.json(projects);
});

app.get('/api/users', verifyToken, isAdmin, async (req, res) => {
  // Fetch all users but exclude their passwords
  const users = await User.find().select('-password');
  res.json(users);
});
// --- TASK ROUTES ---
app.post('/api/tasks', verifyToken, isAdmin, async (req, res) => {
  const task = await Task.create(req.body);
  res.status(201).json(task);
});

app.get('/api/tasks', verifyToken, async (req, res) => {
  // RBAC: Members only see their tasks, Admins see all
  const filter = req.user.role === 'MEMBER' ? { assignee: req.user.id } : {};
  const tasks = await Task.find(filter).populate('project', 'title').populate('assignee', 'name');
  res.json(tasks);
});

app.patch('/api/tasks/:id/status', verifyToken, async (req, res) => {
  const { status } = req.body;
  const task = await Task.findById(req.params.id);
  
  // Prevent members from updating tasks not assigned to them
  if (req.user.role === 'MEMBER' && task.assignee.toString() !== req.user.id) {
    return res.status(403).json({ error: "Unauthorized" });
  }
  
  task.status = status;
  await task.save();
  res.json(task);
});

app.listen(process.env.PORT, () => console.log(`Server running on port ${process.env.PORT}`));