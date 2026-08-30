/**
 * The onboarding wizard's picker seed: genres, each with a curated list of
 * popular artists. Mehfil has no catalogue of its own — songs are fetched at
 * runtime by searching JioSaavn for the picked artists/genres — so this is only
 * the list the listener chooses FROM. JioSaavn-catalogue-friendly (Indian-heavy
 * with global pop). Kept in step with the app's copy (lib/data/taste_genres.dart).
 */
export type Genre = { id: string; label: string; emoji: string; artists: string[] };

export const GENRES: Genre[] = [
  { id: 'bollywood', label: 'Bollywood', emoji: '🎬', artists: ['Arijit Singh', 'Pritam', 'Shreya Ghoshal', 'A.R. Rahman', 'Sonu Nigam', 'Neha Kakkar', 'Amit Trivedi', 'Jubin Nautiyal', 'Vishal-Shekhar', 'Sachin-Jigar', 'Tanishk Bagchi', 'Darshan Raval'] },
  { id: 'punjabi', label: 'Punjabi', emoji: '🪘', artists: ['Diljit Dosanjh', 'AP Dhillon', 'Sidhu Moose Wala', 'Karan Aujla', 'Guru Randhawa', 'Shubh', 'Ammy Virk', 'B Praak', 'Jass Manak', 'Yo Yo Honey Singh', 'Ranjit Bawa', 'Nimrat Khaira'] },
  { id: 'romance', label: 'Romance', emoji: '❤️', artists: ['Arijit Singh', 'Atif Aslam', 'Armaan Malik', 'Shreya Ghoshal', 'Jubin Nautiyal', 'Rahat Fateh Ali Khan', 'Palak Muchhal', 'Darshan Raval', 'KK', 'Neeti Mohan', 'Mohit Chauhan', 'Ash King'] },
  { id: 'pop', label: 'Global Pop', emoji: '✨', artists: ['Taylor Swift', 'The Weeknd', 'Ed Sheeran', 'Dua Lipa', 'Justin Bieber', 'Billie Eilish', 'Ariana Grande', 'Bruno Mars', 'Coldplay', 'Charlie Puth', 'Post Malone', 'Selena Gomez'] },
  { id: 'hiphop', label: 'Hip-Hop', emoji: '🎤', artists: ['Divine', 'Raftaar', 'Badshah', 'KR$NA', 'Seedhe Maut', 'Emiway Bantai', 'MC Stan', 'Ikka', 'Naezy', 'Dino James', 'Raga', 'Kendrick Lamar'] },
  { id: 'nineties', label: '90s Nostalgia', emoji: '📼', artists: ['Kumar Sanu', 'Alka Yagnik', 'Udit Narayan', 'Kishore Kumar', 'Lata Mangeshkar', 'Sonu Nigam', 'Abhijeet', 'Anuradha Paudwal', 'A.R. Rahman', 'Hariharan', 'Kavita Krishnamurthy', 'Jatin-Lalit'] },
  { id: 'indie', label: 'Indie', emoji: '🎸', artists: ['Prateek Kuhad', 'Anuv Jain', 'The Local Train', 'When Chai Met Toast', 'Ritviz', 'Taba Chake', 'Osho Jain', 'Peter Cat Recording Co', 'Lifafa', 'Zaeden', 'Sanam', 'Kaavish'] },
  { id: 'devotional', label: 'Devotional', emoji: '🕉️', artists: ['Kailash Kher', 'Anup Jalota', 'Hariharan', 'Jagjit Singh', 'Anuradha Paudwal', 'Shankar Mahadevan', 'Suresh Wadkar', 'Hansraj Raghuwanshi', 'Maithili Thakur', 'Lata Mangeshkar', 'Krishna Das', 'Sonu Nigam'] },
  { id: 'sufi', label: 'Sufi', emoji: '🎶', artists: ['Rahat Fateh Ali Khan', 'Nusrat Fateh Ali Khan', 'Kailash Kher', 'A.R. Rahman', 'Abida Parveen', 'Harshdeep Kaur', 'Kavita Seth', 'Jubin Nautiyal', 'Farhan Saeed', 'Shafqat Amanat Ali', 'Sain Zahoor', 'Nooran Sisters'] },
  { id: 'dance', label: 'Dance / EDM', emoji: '🔊', artists: ['Guru Randhawa', 'Badshah', 'Yo Yo Honey Singh', 'Nucleya', 'Alan Walker', 'Marshmello', 'David Guetta', 'KSHMR', 'Ritviz', 'DJ Snake', 'Calvin Harris', 'Zaeden'] },
  { id: 'tamil', label: 'Tamil', emoji: '🌴', artists: ['A.R. Rahman', 'Anirudh Ravichander', 'Yuvan Shankar Raja', 'Sid Sriram', 'Harris Jayaraj', 'G.V. Prakash Kumar', 'Santhosh Narayanan', 'Devi Sri Prasad', 'Shankar Mahadevan', 'Hiphop Tamizha', 'D. Imman', 'Dhanush'] },
  { id: 'ghazal', label: 'Ghazal', emoji: '🌹', artists: ['Jagjit Singh', 'Ghulam Ali', 'Mehdi Hassan', 'Pankaj Udhas', 'Talat Aziz', 'Anup Jalota', 'Begum Akhtar', 'Hariharan', 'Farida Khanum', 'Chitra Singh', 'Rahat Fateh Ali Khan', 'Abida Parveen'] },
  { id: 'rock', label: 'Rock', emoji: '🤘', artists: ['Coldplay', 'Linkin Park', 'Imagine Dragons', 'Arctic Monkeys', 'The Local Train', 'Indian Ocean', 'Parikrama', 'OneRepublic', 'Maroon 5', 'Agnee', 'Green Day', 'Nirvana'] },
];

/** Seeds for the "Popular right now" fallback shown when the wizard is skipped. */
export const POPULAR_SEEDS = ['trending', 'top hits', 'Arijit Singh', 'Diljit Dosanjh', 'party'];

export const genreById = (id: string): Genre | undefined => GENRES.find((g) => g.id === id);
