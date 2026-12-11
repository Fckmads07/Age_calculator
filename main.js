const formEl = document.getElementById("age-form");
const birthdayEl = document.getElementById("birthday");
const resultEl = document.getElementById("result");

// Today as YYYY-MM-DD in local time, so the date picker can't go past today
const today = new Date();
birthdayEl.max = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

function calculateAge(event) {
    event.preventDefault();
    const birthdayValue = birthdayEl.value;
    if (birthdayValue === "") {
        resultEl.textContent = "Please enter your birthday.";
        return;
    }
    const age = getAge(birthdayValue);
    if (age === null) {
        resultEl.textContent = "Please enter a valid date.";
    } else if (age < 0) {
        resultEl.textContent = "That date is in the future.";
    } else {
        resultEl.textContent = `Your age is: ${age} ${age === 1 ? "year" : "years"} old`;
    }
}

function getAge(birthdayValue) {
    // Parse "YYYY-MM-DD" as a local date: new Date("YYYY-MM-DD") is UTC midnight,
    // which is still the day before in Montréal, so the age went up one day early.
    const [year, month, day] = birthdayValue.split("-").map(Number);
    const birthDate = new Date(year, month - 1, day);
    if (!year || birthDate.getMonth() !== month - 1) return null;

    const currentDate = new Date();
    let age = currentDate.getFullYear() - birthDate.getFullYear();
    const monthDifference = currentDate.getMonth() - birthDate.getMonth();

    if (monthDifference < 0 ||
        (monthDifference === 0 && currentDate.getDate() < birthDate.getDate())) {
        age--;
    }
    return age;
}

formEl.addEventListener("submit", calculateAge);
