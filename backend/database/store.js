const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data.json');
const SEED_FILE = path.join(__dirname, 'seedData.json');

// Initialize data file from seedData if not existing or empty
function initData() {
  if (!fs.existsSync(DATA_FILE) || fs.readFileSync(DATA_FILE, 'utf8').trim() === '') {
    if (fs.existsSync(SEED_FILE)) {
      const seed = fs.readFileSync(SEED_FILE, 'utf8');
      fs.writeFileSync(DATA_FILE, seed, 'utf8');
    } else {
      fs.writeFileSync(DATA_FILE, JSON.stringify({ users: [], products: [], workers: [], orders: [] }, null, 2));
    }
  }
}

initData();

function readData() {
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading data.json, re-initializing:', err.message);
    initData();
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  }
}

function writeData(data) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('Error writing data.json:', err.message);
  }
}

// Helper to match Mongo-like filter
function matchDoc(doc, filter) {
  if (!filter || Object.keys(filter).length === 0) return true;
  for (const [key, value] of Object.entries(filter)) {
    if (key === '$or' && Array.isArray(value)) {
      const anyMatch = value.some(subFilter => matchDoc(doc, subFilter));
      if (!anyMatch) return false;
      continue;
    }
    if (key.includes('.')) {
      const parts = key.split('.');
      let val = doc;
      for (const p of parts) val = val ? val[p] : undefined;
      if (value instanceof RegExp) {
        if (!value.test(String(val || ''))) return false;
      } else if (val !== value) {
        return false;
      }
      continue;
    }
    const docVal = doc[key];
    if (value instanceof RegExp) {
      if (!value.test(String(docVal || ''))) return false;
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (value.$gte !== undefined && Number(docVal) < Number(value.$gte)) return false;
      if (value.$lte !== undefined && Number(docVal) > Number(value.$lte)) return false;
      if (value.$in !== undefined && Array.isArray(value.$in)) {
        if (!value.$in.includes(docVal)) return false;
      }
    } else if (docVal !== value) {
      return false;
    }
  }
  return true;
}

// Chainable query object simulating Mongoose Query
class QueryBuilder {
  constructor(items, collectionName) {
    this.items = [...items];
    this.collectionName = collectionName;
    this._populateFields = [];
    this._selectFields = null;
  }

  populate(field, select) {
    this._populateFields.push({ field, select });
    return this;
  }

  select(fields) {
    this._selectFields = fields;
    return this;
  }

  sort(sortObj) {
    if (sortObj) {
      const [field, direction] = Object.entries(sortObj)[0];
      const dir = direction === -1 || direction === '-1' || direction === 'desc' ? -1 : 1;
      this.items.sort((a, b) => {
        const valA = a[field] || '';
        const valB = b[field] || '';
        if (valA < valB) return -1 * dir;
        if (valA > valB) return 1 * dir;
        return 0;
      });
    }
    return this;
  }

  skip(count) {
    if (count) this.items = this.items.slice(count);
    return this;
  }

  limit(count) {
    if (count) this.items = this.items.slice(0, count);
    return this;
  }

  then(resolve, reject) {
    try {
      const data = readData();
      let result = this.items.map(item => ({ ...item }));

      // Handle populates
      for (const pop of this._populateFields) {
        const fieldName = typeof pop.field === 'string' ? pop.field : pop.field;
        // fields can be space separated e.g. 'farmer' or 'product seller'
        const fields = fieldName.split(' ');
        for (const f of fields) {
          result = result.map(doc => {
            const refId = doc[f];
            if (!refId) return doc;
            let refItem = null;
            if (f === 'farmer' || f === 'worker' || f === 'buyer' || f === 'seller' || f === 'client' || f === 'user') {
              refItem = data.users.find(u => u._id === refId || u._id === (refId._id || refId));
            } else if (f === 'product') {
              refItem = data.products.find(p => p._id === refId || p._id === (refId._id || refId));
            }
            if (refItem) {
              const clone = { ...refItem };
              delete clone.password;
              return { ...doc, [f]: clone };
            }
            return doc;
          });
        }
      }

      // Handle select exclusion (e.g. -password)
      if (this._selectFields && this._selectFields.startsWith('-')) {
        const exclude = this._selectFields.replace('-', '').trim();
        result = result.map(doc => {
          const c = { ...doc };
          delete c[exclude];
          return c;
        });
      }

      resolve(result);
    } catch (err) {
      if (reject) reject(err);
      else throw err;
    }
  }
}

// Single Document QueryBuilder
class SingleDocBuilder {
  constructor(item, collectionName) {
    this.item = item ? { ...item } : null;
    this.collectionName = collectionName;
    this._populateFields = [];
    this._selectFields = null;
  }

  populate(field, select) {
    this._populateFields.push({ field, select });
    return this;
  }

  select(fields) {
    this._selectFields = fields;
    return this;
  }

  then(resolve, reject) {
    try {
      if (!this.item) {
        resolve(null);
        return;
      }
      const data = readData();
      let doc = { ...this.item };

      for (const pop of this._populateFields) {
        const fields = (typeof pop.field === 'string' ? pop.field : '').split(' ');
        for (const f of fields) {
          const refId = doc[f];
          if (refId) {
            let refItem = null;
            if (['farmer', 'worker', 'buyer', 'seller', 'client', 'user'].includes(f)) {
              refItem = data.users.find(u => u._id === refId || u._id === (refId._id || refId));
            } else if (f === 'product') {
              refItem = data.products.find(p => p._id === refId || p._id === (refId._id || refId));
            }
            if (refItem) {
              const clone = { ...refItem };
              delete clone.password;
              doc[f] = clone;
            }
          }
        }
      }

      if (this._selectFields && !this._selectFields.includes('+password')) {
        delete doc.password;
      }

      resolve(doc);
    } catch (err) {
      if (reject) reject(err);
      else throw err;
    }
  }
}

function createCollection(collectionName) {
  return {
    find(filter = {}) {
      const data = readData();
      const items = (data[collectionName] || []).filter(doc => matchDoc(doc, filter));
      return new QueryBuilder(items, collectionName);
    },

    findOne(filter = {}) {
      const data = readData();
      const item = (data[collectionName] || []).find(doc => matchDoc(doc, filter));
      return new SingleDocBuilder(item, collectionName);
    },

    findById(id) {
      const data = readData();
      const item = (data[collectionName] || []).find(doc => doc._id === id);
      return new SingleDocBuilder(item, collectionName);
    },

    async create(doc) {
      const data = readData();
      const newDoc = {
        _id: doc._id || `${collectionName.slice(0, 3)}_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        ...doc,
        createdAt: doc.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      if (!data[collectionName]) data[collectionName] = [];
      data[collectionName].unshift(newDoc);
      writeData(data);
      return newDoc;
    },

    async findByIdAndUpdate(id, updates, options = {}) {
      const data = readData();
      const idx = (data[collectionName] || []).findIndex(doc => doc._id === id);
      if (idx === -1) return null;
      data[collectionName][idx] = {
        ...data[collectionName][idx],
        ...updates,
        updatedAt: new Date().toISOString(),
      };
      writeData(data);
      const updated = { ...data[collectionName][idx] };
      delete updated.password;
      return updated;
    },

    async findOneAndUpdate(filter, updates, options = {}) {
      const data = readData();
      const idx = (data[collectionName] || []).findIndex(doc => matchDoc(doc, filter));
      if (idx === -1) return null;
      data[collectionName][idx] = {
        ...data[collectionName][idx],
        ...updates,
        updatedAt: new Date().toISOString(),
      };
      writeData(data);
      const updated = { ...data[collectionName][idx] };
      delete updated.password;
      return updated;
    },

    async findOneAndDelete(filter) {
      const data = readData();
      const idx = (data[collectionName] || []).findIndex(doc => matchDoc(doc, filter));
      if (idx === -1) return null;
      const [deleted] = data[collectionName].splice(idx, 1);
      writeData(data);
      return deleted;
    },

    async findByIdAndDelete(id) {
      const data = readData();
      const idx = (data[collectionName] || []).findIndex(doc => doc._id === id);
      if (idx === -1) return null;
      const [deleted] = data[collectionName].splice(idx, 1);
      writeData(data);
      return deleted;
    },

    async countDocuments(filter = {}) {
      const data = readData();
      return (data[collectionName] || []).filter(doc => matchDoc(doc, filter)).length;
    },
  };
}

module.exports = {
  User: createCollection('users'),
  Product: createCollection('products'),
  WorkerService: createCollection('workers'),
  Order: createCollection('orders'),
  Booking: createCollection('bookings'),
  readData,
  writeData,
};
