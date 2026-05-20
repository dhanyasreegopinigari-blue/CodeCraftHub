const express = require('express');
const fs = require('fs').promises;
const path = require('path');

// Initialize Express app
const app = express();

// Middleware to parse JSON bodies
app.use(express.json());

// Path to the JSON data file (same folder as app.js)
const DATA_FILE = path.resolve(__dirname, 'courses.json');

// Allowed status values
const ALLOWED_STATUS = ['Not Started', 'In Progress', 'Completed'];

/*
  Helper: Ensure the data file exists.
  If it doesn't exist, create it with an empty array [].
  This satisfies the requirement to auto-create courses.json.
*/
async function ensureDataFile() {
  try {
    await fs.access(DATA_FILE);
  } catch {
    // Create the file with an empty array
    try {
      // Ensure the directory exists (in most setups this is the same directory)
      await fs.mkdir(path.dirname(DATA_FILE), { recursive: true });
      await fs.writeFile(DATA_FILE, '[]', 'utf8');
    } catch (err) {
      console.error('Failed to create data file:', err);
      throw err;
    }
  }
}

/*
  Helper: Read all courses from the JSON file.
  Returns an array of course objects.
*/
async function readAll() {
  try {
    await ensureDataFile();
    const text = await fs.readFile(DATA_FILE, 'utf8');
    const data = JSON.parse(text);
    if (Array.isArray(data)) return data;
    return [];
  } catch (err) {
    console.error('Error reading data file:', err);
    // On error, return empty array to keep API responsive (with potential data loss risk in real apps)
    return [];
  }
}

/*
  Helper: Write all courses to the JSON file.
  Uses a simple atomic-like write (write to tmp file, then rename) to reduce corruption risk.
*/
async function writeAll(items) {
  try {
    const tmpPath = DATA_FILE + '.tmp';
    await fs.writeFile(tmpPath, JSON.stringify(items, null, 2), 'utf8');
    await fs.rename(tmpPath, DATA_FILE);
  } catch (err) {
    console.error('Error writing data file:', err);
    throw err;
  }
}

/*
  Helper: Validate a course payload for required fields and formats.
  This is used for both POST (create) and PUT (full update).
  Note: For PATCH (partial update) we validate fields selectively in the route handler.
*/
function validateCoursePayload(payload) {
  // Required fields for a full payload
  if (!payload.name || typeof payload.name !== 'string' || payload.name.trim() === '') {
    return 'Missing required field: name';
  }
  if (!payload.description || typeof payload.description !== 'string' || payload.description.trim() === '') {
    return 'Missing required field: description';
  }
  if (!payload.target_date || typeof payload.target_date !== 'string' || payload.target_date.trim() === '') {
    return 'Missing required field: target_date';
  }
  // Validate date format YYYY-MM-DD
  const dateStr = payload.target_date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return 'Invalid target_date format. Expected YYYY-MM-DD';
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) {
    return 'Invalid target_date value';
  }
  if (!payload.status || typeof payload.status !== 'string' || !ALLOWED_STATUS.includes(payload.status)) {
    return `Invalid status. Allowed: ${ALLOWED_STATUS.join(', ')}`;
  }
  return null;
}

/*
  Helper: Determine the next auto-generated ID.
  It finds the maximum existing numeric id and returns max + 1.
  If there are no courses yet, it returns 1.
*/
async function getNextId() {
  const courses = await readAll();
  const maxId = courses.reduce((m, c) => (typeof c.id === 'number' && c.id > m ? c.id : m), 0);
  return maxId + 1;
}

/* ROUTES */

// POST /api/courses - Add a new course
app.post('/api/courses', async (req, res) => {
  try {
    const payload = req.body;

    // Validate required fields
    const err = validateCoursePayload(payload);
    if (err) return res.status(400).json({ error: err });

    // Build new course object
    const id = await getNextId();
    const newCourse = {
      id, // numeric ID starting from 1
      name: payload.name,
      description: payload.description,
      target_date: payload.target_date, // as requested: snake_case
      status: payload.status,
      created_at: new Date().toISOString() // auto-generated timestamp
    };

    // Persist
    const courses = await readAll();
    courses.push(newCourse);
    await writeAll(courses);

    res.status(201).json(newCourse);
  } catch (err) {
    console.error('Error creating course:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/courses - Get all courses
app.get('/api/courses', async (req, res) => {
  try {
    const courses = await readAll();
    res.json(courses);
  } catch (err) {
    console.error('Error reading courses:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/courses/stats - Get statistics about courses
app.get('/api/courses/stats', async (req, res) => {
  try {
    const courses = await readAll();

    // Calculate statistics
    const stats = {
      total: courses.length,
      byStatus: {
        'Not Started': 0,
        'In Progress': 0,
        'Completed': 0
      },
      completionPercentage: 0
    };

    // Count courses by status
    courses.forEach(course => {
      if (stats.byStatus.hasOwnProperty(course.status)) {
        stats.byStatus[course.status]++;
      }
    });

    // Calculate completion percentage
    if (stats.total > 0) {
      stats.completionPercentage = Math.round(
        (stats.byStatus['Completed'] / stats.total) * 100
      );
    }

    res.json(stats);
  } catch (err) {
    console.error('Error fetching statistics:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/courses/:id - Get a specific course
app.get('/api/courses/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const courses = await readAll();
    const course = courses.find(c => c.id === id);
    if (!course) return res.status(404).json({ error: 'Course not found' });

    res.json(course);
  } catch (err) {
    console.error('Error getting course:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/courses/:id - Full update of a course
// Requires all fields to be provided (name, description, target_date, status)
app.put('/api/courses/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const payload = req.body;
    // Validate full payload
    const err = validateCoursePayload(payload);
    if (err) return res.status(400).json({ error: err });

    const courses = await readAll();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Course not found' });

    // Preserve created_at; replace other fields
    const updated = {
      id,
      name: payload.name,
      description: payload.description,
      target_date: payload.target_date,
      status: payload.status,
      created_at: courses[idx].created_at
    };

    courses[idx] = updated;
    await writeAll(courses);

    res.json(updated);
  } catch (err) {
    console.error('Error updating course:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/courses/:id - Partial update of a course
app.patch('/api/courses/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const updates = req.body; // may contain one or more fields

    const courses = await readAll();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Course not found' });

    const existing = courses[idx];
    const merged = { ...existing, ...updates };

    // Validate only provided fields
    if (updates.hasOwnProperty('name')) {
      if (!updates.name || updates.name.toString().trim() === '') {
        return res.status(400).json({ error: 'Missing required field: name' });
      }
    }

    if (updates.hasOwnProperty('description')) {
      if (!updates.description || updates.description.toString().trim() === '') {
        return res.status(400).json({ error: 'Missing required field: description' });
      }
    }

    if (updates.hasOwnProperty('target_date')) {
      const td = updates.target_date;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(td)) {
        return res.status(400).json({ error: 'Invalid target_date format. Expected YYYY-MM-DD' });
      }
      const d = new Date(td);
      if (Number.isNaN(d.getTime())) {
        return res.status(400).json({ error: 'Invalid target_date value' });
      }
    }

    if (updates.hasOwnProperty('status')) {
      if (!ALLOWED_STATUS.includes(updates.status)) {
        return res.status(400).json({ error: `Invalid status. Allowed: ${ALLOWED_STATUS.join(', ')}` });
      }
    }

    // Apply updates
    const updated = { ...existing, ...updates };
    courses[idx] = updated;
    await writeAll(courses);

    res.json(updated);
  } catch (err) {
    console.error('Error patching course:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/courses/:id - Delete a course
app.delete('/api/courses/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid id' });

    const courses = await readAll();
    const idx = courses.findIndex(c => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Course not found' });

    courses.splice(idx, 1);
    await writeAll(courses);

    // 204 No Content on successful delete
    res.status(204).send();
  } catch (err) {
    console.error('Error deleting course:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Start the server on port 5000
const PORT = 5000;

// Ensure data file exists before starting the server
console.log('CodeCraftHub API is starting...');
console.log(`Data will be stored in: ${DATA_FILE}`);

ensureDataFile()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`API is available at: http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to initialize data file. Server not started.', err);
    console.error('Stack trace:', err.stack);
    process.exit(1);
  });

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  process.exit(1);
});
