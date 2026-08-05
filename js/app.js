import { isFirebaseInitialized, auth, db, storage } from './firebase-config.js';
import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { collection, addDoc, getDocs, getDoc, setDoc, doc, updateDoc, query, where, writeBatch } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js";

// --- State ---
let currentUser = null; // { role: 'teacher' | 'student' | 'hod', name: '...', email: '...' }
let currentView = 'login-view';

// --- Role Configuration (For Real Firebase Auth) ---
// Add the exact Gmail addresses of your HODs here:
const HOD_EMAILS = [
    'megalak766@gmail.com', // Restored user's HOD email
    'admin@school.edu'
];

// Data caches
let fetchedClasses = [];
let fetchedStudents = {}; // classId -> [students]

// --- DOM Elements ---
const views = {
    'login-view': document.getElementById('login-view'),
    'teacher-view': document.getElementById('teacher-view'),
    'student-view': document.getElementById('student-view'),
    'hod-view': document.getElementById('hod-view')
};

// --- Initialization ---
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    renderClassDropdowns();
    
    // Set today's date in date pickers
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('attendance-date').value = today;
    document.getElementById('od-date').value = today;
    
    // Listen to Firebase Auth State (handles persistent sessions)
    if (isFirebaseInitialized) {
        onAuthStateChanged(auth, async (user) => {
            if (user) {
                const userEmail = user.email;
                if (HOD_EMAILS.includes(userEmail)) {
                    switchRole('hod', userEmail);
                } else {
                    try {
                        const docRef = doc(db, "teachers", userEmail);
                        const docSnap = await getDoc(docRef);
                        if (docSnap.exists()) {
                            switchRole('teacher', userEmail);
                        } else {
                            switchRole('student', userEmail);
                        }
                    } catch(e) {
                        console.error("Error checking teacher role:", e);
                        switchRole('student', userEmail);
                    }
                }
            }
        });
    }
});

async function renderClassDropdowns() {
    const newStudentClass = document.getElementById('new-student-class');
    const bulkStudentClass = document.getElementById('bulk-student-class');
    const manageStudentClass = document.getElementById('manage-student-class');
    const attendanceClass = document.getElementById('attendance-class');
    const checkboxContainer = document.getElementById('new-teacher-classes-container');
    
    const selects = [attendanceClass, newStudentClass, bulkStudentClass, manageStudentClass];
    
    // Fetch classes from Firestore
    fetchedClasses = [];
    if (isFirebaseInitialized) {
        try {
            const querySnapshot = await getDocs(collection(db, "classes"));
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                fetchedClasses.push({ id: doc.id, name: data.name, section: data.section });
            });
        } catch(e) {
            console.error("Error fetching classes:", e);
        }
    }
    
    selects.forEach(select => {
        if (!select) return;
        select.innerHTML = '<option value="" disabled selected>Select Class</option>';
        fetchedClasses.forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.id;
            opt.textContent = `${c.name} (Sec: ${c.section})`;
            select.appendChild(opt);
        });
    });
    
    if (checkboxContainer) {
        checkboxContainer.innerHTML = '';
        fetchedClasses.forEach(c => {
            const label = document.createElement('label');
            label.className = 'checkbox-item';
            label.innerHTML = `
                <input type="checkbox" name="teacher-classes" value="${c.id}">
                ${c.name} (Sec: ${c.section})
            `;
            checkboxContainer.appendChild(label);
        });
    }
}

function setupEventListeners() {
    // Login
    document.getElementById('login-form').addEventListener('submit', handleRealLogin);
    document.getElementById('google-login-btn').addEventListener('click', handleGoogleLogin);
    document.getElementById('demo-teacher').addEventListener('click', () => switchRole('teacher'));
    document.getElementById('demo-student').addEventListener('click', () => switchRole('student'));
    document.getElementById('demo-hod').addEventListener('click', () => switchRole('hod'));
    
    // Logout
    document.querySelectorAll('.logout-btn').forEach(btn => {
        btn.addEventListener('click', handleLogout);
    });
    
    // Teacher Actions
    document.getElementById('submit-attendance').addEventListener('click', saveAttendance);
    
    // Student Actions
    document.getElementById('od-form').addEventListener('submit', submitODRequest);
}

// --- Navigation ---
function navigateTo(viewId) {
    Object.values(views).forEach(view => {
        view.classList.remove('active');
        setTimeout(() => { view.style.display = 'none'; }, 400); // Wait for fade out
    });
    
    setTimeout(() => {
        views[viewId].style.display = 'block';
        setTimeout(() => views[viewId].classList.add('active'), 50);
    }, 400);
}

// --- Auth Logic ---
function handleRealLogin(e) {
    e.preventDefault();
    const errorEl = document.getElementById('login-error');
    if (!isFirebaseInitialized) {
        errorEl.textContent = 'Firebase is not connected. Use Demo Mode instead.';
        return;
    }
    // Firebase auth logic would go here
    errorEl.textContent = 'Firebase Email Auth requires implementation.';
}

function handleGoogleLogin(e) {
    e.preventDefault();
    const errorEl = document.getElementById('login-error');
    
    if (!isFirebaseInitialized) {
        errorEl.textContent = 'Firebase is not configured. Please use Demo Mode buttons below.';
        return;
    }
    
    const provider = new GoogleAuthProvider();
    signInWithPopup(auth, provider)
        .then(async (result) => {
            const userEmail = result.user.email;
            if (HOD_EMAILS.includes(userEmail)) {
                switchRole('hod', userEmail);
            } else {
                try {
                    const docRef = doc(db, "teachers", userEmail);
                    const docSnap = await getDoc(docRef);
                    if (docSnap.exists()) {
                        switchRole('teacher', userEmail);
                    } else {
                        switchRole('student', userEmail); 
                    }
                } catch(e) {
                    console.error("Error checking teacher role:", e);
                    switchRole('student', userEmail);
                }
            }
        })
        .catch((error) => {
            console.error("Popup error:", error);
            if (error.message.includes('Cross-Origin-Opener-Policy') || error.message.includes('popup')) {
                errorEl.innerHTML = `Popup blocked by browser security. <br>Try opening: <a href="http://127.0.0.1:3000" target="_self">http://127.0.0.1:3000</a> instead of localhost.`;
            } else {
                errorEl.textContent = error.message;
            }
        });
}

function switchRole(role, email = '') {
    currentUser = { 
        role, 
        name: role === 'teacher' ? 'Mr. Teacher' : (role === 'hod' ? 'Dr. HOD' : 'Alex Student'),
        email: email || (role === 'student' ? 'alex@student.com' : '')
    };
    
    if (role === 'teacher') {
        initTeacherDashboard();
        navigateTo('teacher-view');
    } else if (role === 'hod') {
        initHODDashboard();
        navigateTo('hod-view');
    } else {
        initStudentDashboard();
        navigateTo('student-view');
    }
}

function handleLogout() {
    currentUser = null;
    if (isFirebaseInitialized && auth.currentUser) {
        signOut(auth).then(() => {
            navigateTo('login-view');
        }).catch((error) => {
            console.error("Error signing out:", error);
            navigateTo('login-view');
        });
    } else {
        navigateTo('login-view');
    }
}

// --- Teacher Dashboard Logic ---
function initTeacherDashboard() {
    document.getElementById('attendance-class').addEventListener('change', renderStudentList);
    document.getElementById('attendance-date').addEventListener('change', renderStudentList);
    document.getElementById('attendance-hour').addEventListener('change', renderStudentList);
    // don't call renderStudentList here because no class is selected initially.
    renderPendingODRequests();
}

async function renderPendingODRequests() {
    const list = document.getElementById('teacher-od-requests');
    if (!list) return;
    
    if (!isFirebaseInitialized) {
        list.innerHTML = '<div style="text-align: center; color: var(--danger-color);">Firebase not connected.</div>';
        return;
    }
    
    try {
        const q = query(collection(db, "od_requests"), where("status", "==", "pending"));
        const querySnapshot = await getDocs(q);
        
        list.innerHTML = '';
        if (querySnapshot.empty) {
            list.innerHTML = '<div style="text-align: center; color: var(--text-secondary);">No pending requests.</div>';
            return;
        }
        
        const pendingDocs = querySnapshot.docs;
        for (const docSnap of pendingDocs) {
            const od = docSnap.data();
            const id = docSnap.id;
            
            // Try to find the student's real name from the database
            let studentName = od.studentEmail;
            try {
                const qStudent = query(collection(db, "students"), where("email", "==", od.studentEmail));
                const studentSnap = await getDocs(qStudent);
                if (!studentSnap.empty) {
                    studentName = studentSnap.docs[0].data().name;
                }
            } catch(e) {}
            
            const div = document.createElement('div');
            div.style.cssText = 'background: rgba(255,255,255,0.02); padding: 1rem; border-radius: 8px; display: flex; flex-direction: column; border: 1px solid rgba(255,255,255,0.05);';
            div.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <strong style="color: var(--text-color);">${studentName}</strong>
                        <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.1rem;">${od.studentEmail}</div>
                        <div style="font-size: 0.85rem; color: var(--text-secondary); margin-top: 0.4rem;">Date: ${od.date}</div>
                    </div>
                    <button class="btn outline" onclick="const d = document.getElementById('details-${id}'); d.style.display = d.style.display === 'none' ? 'block' : 'none';" style="font-size: 0.75rem; padding: 0.4rem 0.8rem;">Details ▾</button>
                </div>
                
                <div id="details-${id}" style="display: none; background: rgba(0,0,0,0.2); padding: 1rem; border-radius: 6px; margin-top: 1rem; border: 1px solid rgba(255,255,255,0.02);">
                    <div style="font-size: 0.85rem; color: var(--text-color); margin-bottom: 0.8rem;"><strong>Reason:</strong><br><span style="color: var(--text-secondary);">${od.reason}</span></div>
                    ${od.photoUrl ? `<a href="${od.photoUrl}" target="_blank" style="font-size: 0.85rem; color: var(--primary-color); display: inline-block; margin-bottom: 1rem; display: flex; align-items: center; gap: 0.4rem;"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg> View Proof Document</a>` : ''}
                    
                    <div style="font-size: 0.85rem; color: var(--text-color); margin-bottom: 0.5rem;"><strong>Approve for Hours:</strong></div>
                    <div style="display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1rem;" id="hours-${id}">
                        <label style="font-size: 0.8rem; background: rgba(255,255,255,0.05); padding: 0.5rem; border-radius: 4px; display: flex; align-items: center; gap: 0.3rem;"><input type="checkbox" value="1" ${od.requestedHours && od.requestedHours.includes("1") ? 'checked' : (!od.requestedHours ? 'checked' : '')}> 1st</label>
                        <label style="font-size: 0.8rem; background: rgba(255,255,255,0.05); padding: 0.5rem; border-radius: 4px; display: flex; align-items: center; gap: 0.3rem;"><input type="checkbox" value="2" ${od.requestedHours && od.requestedHours.includes("2") ? 'checked' : (!od.requestedHours ? 'checked' : '')}> 2nd</label>
                        <label style="font-size: 0.8rem; background: rgba(255,255,255,0.05); padding: 0.5rem; border-radius: 4px; display: flex; align-items: center; gap: 0.3rem;"><input type="checkbox" value="3" ${od.requestedHours && od.requestedHours.includes("3") ? 'checked' : (!od.requestedHours ? 'checked' : '')}> 3rd</label>
                        <label style="font-size: 0.8rem; background: rgba(255,255,255,0.05); padding: 0.5rem; border-radius: 4px; display: flex; align-items: center; gap: 0.3rem;"><input type="checkbox" value="4" ${od.requestedHours && od.requestedHours.includes("4") ? 'checked' : (!od.requestedHours ? 'checked' : '')}> 4th</label>
                        <label style="font-size: 0.8rem; background: rgba(255,255,255,0.05); padding: 0.5rem; border-radius: 4px; display: flex; align-items: center; gap: 0.3rem;"><input type="checkbox" value="5" ${od.requestedHours && od.requestedHours.includes("5") ? 'checked' : (!od.requestedHours ? 'checked' : '')}> 5th</label>
                    </div>

                    <div style="font-size: 0.85rem; color: var(--text-color); margin-bottom: 0.5rem;"><strong>Feedback / Reason:</strong></div>
                    <select id="feedback-${id}" style="margin-bottom: 1rem; width: 100%;">
                        <option value="Approved as requested">Approved as requested</option>
                        <option value="Approved for partial hours only">Approved for partial hours only</option>
                        <option value="Declined: Insufficient Proof">Declined: Insufficient Proof</option>
                        <option value="Declined: Invalid Reason">Declined: Invalid Reason</option>
                        <option value="Declined: Other">Declined: Other</option>
                    </select>

                    <div style="display: flex; gap: 0.5rem;">
                        <button class="btn primary" onclick="handleODReview('${id}', 'approved')" style="flex: 1; padding: 0.5rem; font-size: 0.85rem;">Approve OD</button>
                        <button class="btn secondary" onclick="handleODReview('${id}', 'rejected')" style="flex: 1; padding: 0.5rem; font-size: 0.85rem; background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.2);">Decline</button>
                    </div>
                </div>
            `;
            list.appendChild(div);
        }
    } catch(error) {
        list.innerHTML = `<div style="text-align: center; color: var(--danger-color);">${error.message}</div>`;
    }
}

window.handleODReview = async function(docId, status) {
    if (!confirm(`Are you sure you want to ${status} this request?`)) return;
    
    let approvedHours = [];
    const feedbackEl = document.getElementById(`feedback-${docId}`);
    const feedback = feedbackEl ? feedbackEl.value : '';
    
    if (status === 'approved') {
        const container = document.getElementById(`hours-${docId}`);
        if (container) {
            const checkboxes = container.querySelectorAll('input[type="checkbox"]:checked');
            approvedHours = Array.from(checkboxes).map(cb => cb.value);
            if (approvedHours.length === 0) {
                alert("Please select at least one hour to approve OD for.");
                return;
            }
        }
    }
    
    try {
        await updateDoc(doc(db, "od_requests", docId), { 
            status: status,
            approvedHours: approvedHours,
            feedback: feedback
        });
        
        if (status === 'approved') {
            const odSnap = await getDoc(doc(db, "od_requests", docId));
            const odData = odSnap.data();
            
            const qStudent = query(collection(db, "students"), where("email", "==", odData.studentEmail));
            const studentSnap = await getDocs(qStudent);
            
            if (!studentSnap.empty) {
                const studentDoc = studentSnap.docs[0];
                const studentId = studentDoc.id;
                const classId = studentDoc.data().classId;
                
                const qAtt = query(collection(db, "attendance"), 
                    where("classId", "==", classId),
                    where("date", "==", odData.date)
                );
                const attSnap = await getDocs(qAtt);
                
                if (!attSnap.empty) {
                    const batch = writeBatch(db);
                    attSnap.forEach(attDoc => {
                        // Only retroactively update if this document's hour is in the approved hours array
                        if (approvedHours.includes(attDoc.data().hour)) {
                            const records = attDoc.data().records || {};
                            records[studentId] = 'present';
                            batch.update(attDoc.ref, { records: records });
                        }
                    });
                    await batch.commit();
                }
            }
        }
        
        await renderPendingODRequests();
    } catch(error) {
        alert("Error updating request: " + error.message);
    }
};

async function renderStudentList() {
    const list = document.getElementById('teacher-student-list');
    const classId = document.getElementById('attendance-class').value;
    const date = document.getElementById('attendance-date').value;
    const hour = document.getElementById('attendance-hour').value;
    list.innerHTML = '';
    
    if (!classId) {
        list.innerHTML = '<div style="padding: 1rem; color: var(--text-secondary); text-align: center;">Please select a class.</div>';
        return;
    }
    if (!hour) {
        list.innerHTML = '<div style="padding: 1rem; color: var(--text-secondary); text-align: center;">Please select an hour.</div>';
        return;
    }
    
    if (!isFirebaseInitialized) {
        list.innerHTML = '<div style="padding: 1rem; color: var(--danger-color); text-align: center;">Firebase not connected. Use Demo Mode.</div>';
        return;
    }
    
    list.innerHTML = '<div style="padding: 1rem; text-align: center;">Loading students...</div>';
    
    try {
        const qOD = query(collection(db, "od_requests"), 
            where("status", "==", "approved"),
            where("date", "==", date)
        );
        const odSnapshot = await getDocs(qOD);
        const approvedODEmails = new Set();
        odSnapshot.forEach(d => {
            const odData = d.data();
            // Check if this hour is in their approvedHours array (fallback to true for old ODs)
            if (!odData.approvedHours || odData.approvedHours.includes(hour)) {
                approvedODEmails.add(odData.studentEmail);
            }
        });
        
        const q = query(collection(db, "students"), where("classId", "==", classId));
        const querySnapshot = await getDocs(q);
        
        const students = [];
        querySnapshot.forEach((docSnap) => {
            const studentData = docSnap.data();
            const isOD = approvedODEmails.has(studentData.email);
            students.push({ 
                id: docSnap.id, 
                ...studentData, 
                status: isOD ? 'present' : null,
                isOD: isOD 
            });
        });
        
        // Sort students by HOD's custom orderIndex if it exists
        students.sort((a, b) => {
            if (a.orderIndex !== undefined && b.orderIndex !== undefined) return a.orderIndex - b.orderIndex;
            if (a.name && b.name) return a.name.localeCompare(b.name);
            return 0;
        });
        
        fetchedStudents[classId] = students; // Cache for saveAttendance
        list.innerHTML = '';
        
        if (students.length === 0) {
            list.innerHTML = '<div style="padding: 1rem; color: var(--text-secondary); text-align: center;">No students found for this class.</div>';
            return;
        }
        
        students.forEach(student => {
            const row = document.createElement('div');
            row.className = 'student-row';
            if (student.isOD) {
                row.innerHTML = `
                    <span>${student.name} <span class="badge" style="font-size: 0.6rem; padding: 2px 6px; margin-left: 0.5rem; background: rgba(34, 197, 94, 0.2); color: #22c55e; border: 1px solid rgba(34, 197, 94, 0.3);">OD Approved</span></span>
                    <div class="attendance-toggle">
                        <button class="toggle-btn present active" style="pointer-events: none; border-color: #22c55e;" data-id="${student.id}" data-val="present">OD (Present)</button>
                    </div>
                `;
            } else {
                row.innerHTML = `
                    <span>${student.name}</span>
                    <div class="attendance-toggle">
                        <button class="toggle-btn present ${student.status === 'present' ? 'active' : ''}" data-id="${student.id}" data-val="present">Present</button>
                        <button class="toggle-btn absent ${student.status === 'absent' ? 'active' : ''}" data-id="${student.id}" data-val="absent">Absent</button>
                    </div>
                `;
            }
            list.appendChild(row);
        });
        
        // Add event listeners to toggles
        document.querySelectorAll('.toggle-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = e.target.dataset.id;
                const val = e.target.dataset.val;
                
                // Update local state
                const s = fetchedStudents[classId].find(s => s.id === id);
                if (s) s.status = val;
                
                // Update UI without full re-render
                const parentRow = e.target.closest('.attendance-toggle');
                parentRow.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
            });
        });
    } catch(error) {
        list.innerHTML = `<div style="padding: 1rem; color: var(--danger-color); text-align: center;">${error.message}</div>`;
    }
}

async function saveAttendance() {
    const statusEl = document.getElementById('attendance-save-status');
    const classId = document.getElementById('attendance-class').value;
    const hour = document.getElementById('attendance-hour').value;
    const date = document.getElementById('attendance-date').value;
    
    if (!classId || !hour || !date) {
        statusEl.style.color = 'var(--warning-color, #f59e0b)';
        statusEl.textContent = 'Please select Class, Date, and Hour.';
        setTimeout(() => statusEl.textContent = '', 3000);
        return;
    }
    
    const students = fetchedStudents[classId] || [];
    const allMarked = students.length > 0 && students.every(s => s.status !== null);
    
    if (!allMarked || students.length === 0) {
        statusEl.style.color = 'var(--warning-color, #f59e0b)';
        statusEl.textContent = students.length === 0 ? 'No students to mark.' : 'Please mark attendance for all students.';
        setTimeout(() => statusEl.textContent = '', 3000);
        return;
    }
    
    const btn = document.getElementById('submit-attendance');
    const originalText = btn.textContent;
    btn.textContent = 'Saving...';
    btn.disabled = true;
    
    try {
        if (!isFirebaseInitialized) throw new Error("Firebase not connected.");
        
        const attendanceRecord = {};
        students.forEach(s => {
            attendanceRecord[s.id] = s.status;
        });
        
        const docId = `${classId}_${date}_${hour}`;
        
        await setDoc(doc(db, "attendance", docId), {
            classId: classId,
            date: date,
            hour: hour,
            records: attendanceRecord,
            submittedAt: new Date().toISOString()
        });
        
        statusEl.style.color = 'var(--success-color)';
        statusEl.textContent = 'Attendance saved successfully!';
        
        // Reset local status
        students.forEach(s => s.status = null);
        document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
        
    } catch(error) {
        statusEl.style.color = 'var(--danger-color)';
        statusEl.textContent = error.message;
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
        setTimeout(() => statusEl.textContent = '', 3000);
    }
}

// --- Student Dashboard Logic ---
async function initStudentDashboard() {
    document.getElementById('total-present').textContent = '...';
    document.getElementById('total-absent').textContent = '...';
    
    // 1. Fetch current student document to get classId and studentId
    if (!currentUser || !currentUser.email) return;
    
    try {
        const qStudent = query(collection(db, "students"), where("email", "==", currentUser.email));
        const studentSnap = await getDocs(qStudent);
        if (studentSnap.empty) throw new Error("Student record not found.");
        
        const studentDoc = studentSnap.docs[0];
        const studentData = studentDoc.data();
        const studentId = studentDoc.id;
        const classId = studentData.classId;
        
        // Save these globally or attach to element for the calendar listener
        document.getElementById('student-calendar-date').dataset.studentId = studentId;
        document.getElementById('student-calendar-date').dataset.classId = classId;
        
        // 2. Fetch all attendance records for this class
        const qAtt = query(collection(db, "attendance"), where("classId", "==", classId));
        const attSnap = await getDocs(qAtt);
        
        let present = 0;
        let absent = 0;
        
        attSnap.forEach(docSnap => {
            const data = docSnap.data();
            if (data.records && data.records[studentId]) {
                if (data.records[studentId] === 'present') present++;
                else if (data.records[studentId] === 'absent') absent++;
            }
        });
        
        document.getElementById('total-present').textContent = present;
        document.getElementById('total-absent').textContent = absent;
        
        const total = present + absent;
        const percentage = total === 0 ? 0 : Math.round((present / total) * 100);
        document.getElementById('attendance-percentage').textContent = `${percentage}%`;
        const circle = document.getElementById('attendance-circle');
        circle.setAttribute('stroke-dasharray', `${percentage}, 100`);
        
        // Hook up the calendar listener
        const calInput = document.getElementById('student-calendar-date');
        calInput.removeEventListener('change', handleStudentCalendarChange);
        calInput.addEventListener('change', handleStudentCalendarChange);
        
        // Default to today
        const today = new Date().toISOString().split('T')[0];
        calInput.value = today;
        handleStudentCalendarChange({ target: calInput });
        
    } catch(e) {
        console.error("Error loading student dashboard:", e);
        document.getElementById('total-present').textContent = 'Err';
        document.getElementById('total-absent').textContent = 'Err';
    }
    
    await renderODHistory();
}

async function handleStudentCalendarChange(e) {
    const date = e.target.value;
    const studentId = e.target.dataset.studentId;
    const classId = e.target.dataset.classId;
    const hoursContainer = document.getElementById('student-calendar-hours');
    
    if (!date || !studentId || !classId) return;
    
    hoursContainer.innerHTML = '<div style="text-align: center; color: var(--text-secondary);">Loading...</div>';
    
    try {
        const q = query(collection(db, "attendance"), where("classId", "==", classId), where("date", "==", date));
        const snap = await getDocs(q);
        
        // Build a map of hour -> status
        const hoursStatus = {};
        snap.forEach(docSnap => {
            const data = docSnap.data();
            if (data.records && data.records[studentId]) {
                hoursStatus[data.hour] = data.records[studentId];
            }
        });
        
        hoursContainer.innerHTML = '';
        for (let i = 1; i <= 5; i++) {
            const status = hoursStatus[i.toString()];
            
            let badgeHtml = '<span class="badge" style="background: rgba(255,255,255,0.1); color: var(--text-secondary);">Not Marked Yet</span>';
            if (status === 'present') {
                badgeHtml = '<span class="badge badge-teacher" style="background: rgba(46, 213, 115, 0.2); color: var(--success-color); border: 1px solid var(--success-color);">Present</span>';
            } else if (status === 'absent') {
                badgeHtml = '<span class="badge" style="background: rgba(255, 71, 87, 0.2); color: var(--danger-color); border: 1px solid var(--danger-color);">Absent</span>';
            }
            
            const div = document.createElement('div');
            div.style.cssText = 'display: flex; justify-content: space-between; padding: 0.8rem; background: rgba(0,0,0,0.2); border-radius: 6px; border: 1px solid rgba(255,255,255,0.02); align-items: center;';
            div.innerHTML = `
                <strong style="color: var(--text-color);">${i}${i===1?'st':i===2?'nd':i===3?'rd':'th'} Hour</strong>
                ${badgeHtml}
            `;
            hoursContainer.appendChild(div);
        }
        
    } catch(error) {
        hoursContainer.innerHTML = `<div style="text-align: center; color: var(--danger-color);">Error loading data.</div>`;
    }
}

async function renderODHistory() {
    const list = document.getElementById('od-history-list');
    list.innerHTML = '<div style="text-align: center; color: var(--text-secondary);">Loading...</div>';
    
    if (!isFirebaseInitialized || !currentUser) {
        list.innerHTML = '<div style="text-align: center; color: var(--danger-color);">Firebase not connected.</div>';
        return;
    }
    
    try {
        const q = query(collection(db, "od_requests"), where("studentEmail", "==", currentUser.email || 'demo'));
        const querySnapshot = await getDocs(q);
        
        list.innerHTML = '';
        if (querySnapshot.empty) {
            list.innerHTML = '<div style="text-align: center; color: var(--text-secondary);">No OD requests found.</div>';
            return;
        }
        
        querySnapshot.forEach(docSnap => {
            const od = docSnap.data();
            const li = document.createElement('li');
            li.className = 'history-item';
            
            let requestedHoursText = od.requestedHours ? `Requested Hours: ${od.requestedHours.join(', ')}` : '';
            let feedbackText = od.feedback ? `<div style="font-size: 0.8rem; color: var(--primary-color); margin-top: 0.4rem;"><strong>Feedback:</strong> ${od.feedback}</div>` : '';
            
            li.innerHTML = `
                <div>
                    <strong>${od.date}</strong>
                    <div style="font-size: 0.75rem; color: var(--text-secondary); margin-top: 0.1rem;">${requestedHoursText}</div>
                    <p style="font-size: 0.8rem; color: var(--text-secondary); margin-top: 0.2rem;">${od.reason}</p>
                    ${od.photoUrl ? `<a href="${od.photoUrl}" target="_blank" style="font-size: 0.75rem; color: var(--primary-color); display: inline-block; margin-top: 0.25rem;">View Attached Proof</a>` : ''}
                    ${feedbackText}
                </div>
                <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 0.3rem;">
                    <span class="status-badge ${od.status}">${od.status.charAt(0).toUpperCase() + od.status.slice(1)}</span>
                    ${od.status === 'approved' && od.approvedHours ? `<span style="font-size: 0.7rem; color: var(--text-secondary);">Approved: ${od.approvedHours.join(', ')}</span>` : ''}
                </div>
            `;
            list.appendChild(li);
        });
    } catch(error) {
        list.innerHTML = `<div style="text-align: center; color: var(--danger-color);">${error.message}</div>`;
    }
}

async function submitODRequest(e) {
    e.preventDefault();
    const date = document.getElementById('od-date').value;
    const reason = document.getElementById('od-reason').value;
    const photoInput = document.getElementById('od-photo');
    const btn = e.target.querySelector('button[type="submit"]');
    
    const originalText = btn.textContent;
    btn.textContent = 'Submitting...';
    btn.disabled = true;
    
    try {
        if (!isFirebaseInitialized) throw new Error("Firebase not connected.");
        
        const checkboxes = document.querySelectorAll('.od-hour-cb:checked');
        const requestedHours = Array.from(checkboxes).map(cb => cb.value);
        if (requestedHours.length === 0) {
            throw new Error("Please select at least one requested hour.");
        }
        
        let photoUrl = null;
        if (photoInput && photoInput.files && photoInput.files[0]) {
            const file = photoInput.files[0];
            btn.textContent = 'Uploading Proof...';
            const storageRef = ref(storage, `od_proofs/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9.]/g, '')}`);
            const snapshot = await uploadBytes(storageRef, file);
            photoUrl = await getDownloadURL(snapshot.ref);
        }
        
        btn.textContent = 'Saving Request...';
        await addDoc(collection(db, "od_requests"), {
            studentEmail: currentUser ? currentUser.email : 'demo',
            date: date,
            reason: reason,
            requestedHours: requestedHours,
            photoUrl: photoUrl,
            status: 'pending',
            createdAt: new Date().toISOString()
        });
        
        await renderODHistory();
        e.target.reset();
        document.getElementById('od-date').value = new Date().toISOString().split('T')[0];
    } catch(error) {
        alert(error.message);
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
    }
}

// --- HOD Dashboard Logic ---
function initHODDashboard() {
    const createForm = document.getElementById('create-class-form');
    createForm.removeEventListener('submit', handleCreateClass);
    createForm.addEventListener('submit', handleCreateClass);

    const studentForm = document.getElementById('add-student-form');
    studentForm.removeEventListener('submit', handleAddStudent);
    studentForm.addEventListener('submit', handleAddStudent);
    
    const bulkForm = document.getElementById('bulk-add-student-form');
    bulkForm.removeEventListener('submit', handleBulkAddStudents);
    bulkForm.addEventListener('submit', handleBulkAddStudents);
    
    const teacherForm = document.getElementById('add-teacher-form');
    teacherForm.removeEventListener('submit', handleAddTeacher);
    teacherForm.addEventListener('submit', handleAddTeacher);
    
    document.getElementById('manage-student-class').addEventListener('change', renderHODStudentManager);
    document.getElementById('save-student-order-btn').addEventListener('click', saveStudentOrder);
}

async function handleCreateClass(e) {
    e.preventDefault();
    const name = document.getElementById('new-class-name').value;
    const section = document.getElementById('new-class-section').value;
    const btn = e.target.querySelector('button[type="submit"]');
    const statusEl = document.getElementById('create-class-status');
    
    const originalText = btn.textContent;
    btn.textContent = 'Creating...';
    btn.disabled = true;
    
    try {
        if (!isFirebaseInitialized) throw new Error("Firebase not connected.");
        
        const id = name.toLowerCase().replace(/[^a-z0-9]/g, '') + section.toLowerCase().replace(/[^a-z0-9]/g, '');
        
        // Write to Firestore
        await setDoc(doc(db, "classes", id), {
            name: name,
            section: section,
            createdAt: new Date().toISOString()
        });
        
        await renderClassDropdowns(); // Re-render from db
        
        statusEl.style.color = 'var(--success-color)';
        statusEl.textContent = `Class ${name} (Sec ${section}) created successfully!`;
        e.target.reset();
    } catch (error) {
        statusEl.style.color = 'var(--danger-color)';
        statusEl.textContent = error.message;
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
        setTimeout(() => statusEl.textContent = '', 3000);
    }
}

async function handleAddStudent(e) {
    e.preventDefault();
    const name = document.getElementById('new-student-name').value;
    const email = document.getElementById('new-student-email').value;
    const classId = document.getElementById('new-student-class').value;
    const btn = e.target.querySelector('button[type="submit"]');
    const statusEl = document.getElementById('add-student-status');
    
    const originalText = btn.textContent;
    btn.textContent = 'Adding...';
    btn.disabled = true;
    
    try {
        if (!isFirebaseInitialized) throw new Error("Firebase not connected.");
        
        await addDoc(collection(db, "students"), {
            name: name,
            email: email,
            classId: classId,
            createdAt: new Date().toISOString()
        });
        
        statusEl.style.color = 'var(--success-color)';
        statusEl.textContent = `Student ${name} added successfully!`;
        e.target.reset();
    } catch(error) {
        statusEl.style.color = 'var(--danger-color)';
        statusEl.textContent = error.message;
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
        setTimeout(() => statusEl.textContent = '', 3000);
    }
}

async function handleAddTeacher(e) {
    e.preventDefault();
    const email = document.getElementById('new-teacher-email').value;
    const btn = e.target.querySelector('button[type="submit"]');
    const statusEl = document.getElementById('add-teacher-status');
    
    const checkboxes = document.querySelectorAll('input[name="teacher-classes"]:checked');
    const classIds = Array.from(checkboxes).map(cb => cb.value);
    
    if (classIds.length === 0) {
        statusEl.style.color = 'var(--warning-color, #f59e0b)';
        statusEl.textContent = 'Please select at least one class.';
        setTimeout(() => statusEl.textContent = '', 3000);
        return;
    }
    
    const originalText = btn.textContent;
    btn.textContent = 'Assigning...';
    btn.disabled = true;
    
    try {
        if (!isFirebaseInitialized) throw new Error("Firebase not connected.");
        
        // Write to Firestore (doc ID is the teacher's email)
        await setDoc(doc(db, "teachers", email), {
            email: email,
            classes: classIds,
            createdAt: new Date().toISOString()
        });
        
        statusEl.style.color = 'var(--success-color)';
        statusEl.textContent = `Teacher (${email}) authorized and assigned to ${classIds.length} classes!`;
        e.target.reset();
    } catch(error) {
        statusEl.style.color = 'var(--danger-color)';
        statusEl.textContent = error.message;
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
        setTimeout(() => statusEl.textContent = '', 4000);
    }
}

function handleBulkAddStudents(e) {
    e.preventDefault();
    const classId = document.getElementById('bulk-student-class').value;
    const fileInput = document.getElementById('bulk-student-csv');
    const btn = e.target.querySelector('button[type="submit"]');
    const statusEl = document.getElementById('bulk-add-status');
    
    if (fileInput.files.length === 0) return;
    
    const file = fileInput.files[0];
    const reader = new FileReader();
    
    const originalText = btn.textContent;
    btn.textContent = 'Processing...';
    btn.disabled = true;
    
    reader.onload = async (event) => {
        try {
            if (!isFirebaseInitialized) throw new Error("Firebase not connected.");
            
            const text = event.target.result;
            const rows = text.split('\n').map(row => row.trim()).filter(row => row.length > 0);
            
            let addedCount = 0;
            const batch = writeBatch(db);
            
            rows.forEach(row => {
                const parts = row.split(',');
                if (parts.length >= 1) {
                    const name = parts[0].trim();
                    const email = parts.length >= 2 ? parts[1].trim() : '';
                    
                    if (name) {
                        const newStudentRef = doc(collection(db, "students"));
                        batch.set(newStudentRef, {
                            name: name,
                            email: email,
                            classId: classId,
                            createdAt: new Date().toISOString()
                        });
                        addedCount++;
                    }
                }
            });
            
            if (addedCount > 0) {
                await batch.commit();
            }
            
            statusEl.style.color = 'var(--success-color)';
            statusEl.textContent = `Successfully added ${addedCount} students!`;
            
            e.target.reset();
        } catch(error) {
            statusEl.style.color = 'var(--danger-color)';
            statusEl.textContent = error.message;
        } finally {
            btn.textContent = originalText;
            btn.disabled = false;
            setTimeout(() => statusEl.textContent = '', 4000);
        }
    };
    
    reader.onerror = () => {
        statusEl.style.color = 'var(--danger-color)';
        statusEl.textContent = 'Error reading the CSV file.';
        btn.textContent = originalText;
        btn.disabled = false;
    };
    
    reader.readAsText(file);
}

// --- HOD Student Management ---
window.renderHODStudentManager = async function() {
    const classId = document.getElementById('manage-student-class').value;
    const list = document.getElementById('hod-student-list');
    const saveBtn = document.getElementById('save-student-order-btn');
    
    if (!classId) return;
    
    list.innerHTML = '<div style="text-align: center; color: var(--text-secondary);">Loading students...</div>';
    saveBtn.style.display = 'none';
    
    try {
        const q = query(collection(db, "students"), where("classId", "==", classId));
        const snapshot = await getDocs(q);
        
        const students = [];
        snapshot.forEach(doc => students.push({ id: doc.id, ...doc.data() }));
        
        // Sort by orderIndex if exists, else by name
        students.sort((a, b) => {
            if (a.orderIndex !== undefined && b.orderIndex !== undefined) return a.orderIndex - b.orderIndex;
            if (a.name && b.name) return a.name.localeCompare(b.name);
            return 0;
        });
        
        list.innerHTML = '';
        if (students.length === 0) {
            list.innerHTML = '<div style="text-align: center; color: var(--text-secondary);">No students in this class.</div>';
            return;
        }
        
        students.forEach((student, index) => {
            const div = document.createElement('div');
            div.className = 'hod-student-row';
            div.style.cssText = 'display: flex; gap: 0.5rem; background: rgba(255,255,255,0.02); padding: 0.5rem; border-radius: 6px; align-items: center; border: 1px solid rgba(255,255,255,0.05);';
            div.dataset.id = student.id;
            
            div.innerHTML = `
                <div style="display: flex; flex-direction: column; gap: 0.2rem;">
                    <button class="btn outline up-btn" onclick="moveStudentUp(this)" style="padding: 0.1rem 0.3rem; font-size: 0.6rem;">▲</button>
                    <button class="btn outline down-btn" onclick="moveStudentDown(this)" style="padding: 0.1rem 0.3rem; font-size: 0.6rem;">▼</button>
                </div>
                <div style="flex: 1; display: flex; flex-direction: column; gap: 0.2rem;">
                    <input type="text" value="${student.name}" class="student-name-input" style="background: transparent; border: 1px solid transparent; color: var(--text-color); font-weight: bold; width: 100%; padding: 0.2rem;" readonly>
                    <input type="email" value="${student.email}" class="student-email-input" style="background: transparent; border: 1px solid transparent; color: var(--text-secondary); font-size: 0.8rem; width: 100%; padding: 0.2rem;" readonly>
                </div>
                <button class="btn secondary edit-btn" onclick="toggleStudentEdit(this, '${student.id}')" style="padding: 0.4rem 0.8rem; font-size: 0.8rem;">Edit</button>
            `;
            list.appendChild(div);
        });
        
        saveBtn.style.display = 'block';
    } catch(e) {
        list.innerHTML = `<div style="text-align: center; color: var(--danger-color);">${e.message}</div>`;
    }
}

window.toggleStudentEdit = async function(btn, studentId) {
    const row = btn.closest('.hod-student-row');
    const nameInput = row.querySelector('.student-name-input');
    const emailInput = row.querySelector('.student-email-input');
    
    if (btn.textContent === 'Edit') {
        nameInput.readOnly = false;
        emailInput.readOnly = false;
        nameInput.style.border = '1px solid var(--primary-color)';
        emailInput.style.border = '1px solid var(--primary-color)';
        nameInput.style.background = 'rgba(0,0,0,0.2)';
        emailInput.style.background = 'rgba(0,0,0,0.2)';
        nameInput.focus();
        btn.textContent = 'Save';
        btn.classList.replace('secondary', 'primary');
    } else {
        const newName = nameInput.value;
        const newEmail = emailInput.value;
        
        btn.textContent = 'Saving...';
        btn.disabled = true;
        try {
            await updateDoc(doc(db, "students", studentId), {
                name: newName,
                email: newEmail
            });
            nameInput.readOnly = true;
            emailInput.readOnly = true;
            nameInput.style.border = '1px solid transparent';
            emailInput.style.border = '1px solid transparent';
            nameInput.style.background = 'transparent';
            emailInput.style.background = 'transparent';
            btn.textContent = 'Edit';
            btn.classList.replace('primary', 'secondary');
        } catch(e) {
            alert('Failed to update student: ' + e.message);
            btn.textContent = 'Save';
        }
        btn.disabled = false;
    }
}

window.moveStudentUp = function(btn) {
    const row = btn.closest('.hod-student-row');
    const prev = row.previousElementSibling;
    if (prev) {
        row.parentNode.insertBefore(row, prev);
    }
}

window.moveStudentDown = function(btn) {
    const row = btn.closest('.hod-student-row');
    const next = row.nextElementSibling;
    if (next) {
        row.parentNode.insertBefore(next, row);
    }
}

window.saveStudentOrder = async function() {
    const btn = document.getElementById('save-student-order-btn');
    const status = document.getElementById('save-student-order-status');
    const rows = document.querySelectorAll('.hod-student-row');
    
    if (rows.length === 0) return;
    
    const originalText = btn.textContent;
    btn.textContent = 'Saving...';
    btn.disabled = true;
    
    try {
        const batch = writeBatch(db);
        rows.forEach((row, index) => {
            const studentId = row.dataset.id;
            batch.update(doc(db, "students", studentId), {
                orderIndex: index
            });
        });
        await batch.commit();
        
        status.style.color = 'var(--success-color)';
        status.textContent = 'Order saved successfully!';
        setTimeout(() => status.textContent = '', 3000);
    } catch(e) {
        status.style.color = 'var(--danger-color)';
        status.textContent = e.message;
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
    }
}