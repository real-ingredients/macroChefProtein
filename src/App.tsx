import React, { useState, useEffect } from 'react';
import { auth, db, loginWithGoogle, logout } from './lib/firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, setDoc, collection, onSnapshot, query, orderBy, limit, addDoc, where } from 'firebase/firestore';
import { UserProfile, Recipe, MealLog } from './types';
import { generateRecipe } from './services/geminiService';
import { 
  ChefHat, 
  Calendar, 
  User as UserIcon, 
  Plus, 
  LogOut, 
  ChevronRight, 
  Flame, 
  Dumbbell, 
  Clock,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  Share2,
  RotateCw,
  LayoutDashboard,
  Search,
  Twitter,
  Facebook,
  Link as LinkIcon,
  Copy,
  ExternalLink
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format, startOfWeek, addDays, isSameDay } from 'date-fns';

// --- Components ---

const Button = ({ children, onClick, variant = 'primary', className = '', disabled = false }: any) => {
  const base = "px-4 py-2 rounded-xl font-medium transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed";
  const variants: any = {
    primary: "bg-orange-600 text-white hover:bg-orange-700 shadow-lg shadow-orange-200",
    secondary: "bg-white text-slate-900 border border-slate-200 hover:bg-slate-50",
    ghost: "text-slate-600 hover:bg-slate-100",
    danger: "bg-red-50 text-red-600 hover:bg-red-100"
  };
  return (
    <button onClick={onClick} disabled={disabled} className={`${base} ${variants[variant]} ${className}`}>
      {children}
    </button>
  );
};

const Card = ({ children, className = "" }: any) => (
  <div className={`bg-white rounded-2xl border border-slate-100 shadow-sm p-6 ${className}`}>
    {children}
  </div>
);

const Input = ({ label, className = '', ...props }: any) => (
  <div className="space-y-1">
    {label && <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{label}</label>}
    <input 
      {...props} 
      className={`w-full px-4 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition-all ${className}`}
    />
  </div>
);

const Select = ({ label, options, ...props }: any) => (
  <div className="space-y-1">
    {label && <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{label}</label>}
    <select 
      {...props} 
      className="w-full px-4 py-2 rounded-xl border border-slate-200 focus:ring-2 focus:ring-orange-500 focus:border-transparent outline-none transition-all bg-white"
    >
      {options.map((opt: any) => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </select>
  </div>
);

// --- Main App ---

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mealLogs, setMealLogs] = useState<MealLog[]>([]);
  const [communityRecipes, setCommunityRecipes] = useState<Recipe[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [plannerRecipes, setPlannerRecipes] = useState<any>({});
  const [plannerBaseIngredients, setPlannerBaseIngredients] = useState<any>({});
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
  };

  useEffect(() => {
    let unsubscribeLogs: (() => void) | null = null;
    let unsubscribeRecipes: (() => void) | null = null;

    const handleFirestoreError = (error: any, operation: string, path: string) => {
      const errInfo = {
        error: error.message,
        operationType: operation,
        path,
        authInfo: {
          userId: auth.currentUser?.uid,
          email: auth.currentUser?.email,
          emailVerified: auth.currentUser?.emailVerified,
        }
      };
      console.error(`Firestore Error [${operation}]:`, JSON.stringify(errInfo));
      showToast(`Permission error in ${operation}. Check console for details.`, 'error');
    };

    const unsubscribeAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      
      // Clean up previous logs listener if user changed
      if (unsubscribeLogs) {
        unsubscribeLogs();
        unsubscribeLogs = null;
      }

      if (u) {
        const docRef = doc(db, 'users', u.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          setProfile(docSnap.data() as UserProfile);
        } else {
          setShowProfileModal(true);
        }

        // Listen for meal logs
        const logsPath = `users/${u.uid}/mealLogs`;
        const logsQuery = query(collection(db, logsPath), orderBy('timestamp', 'desc'), limit(50));
        unsubscribeLogs = onSnapshot(logsQuery, 
          (snapshot) => {
            setMealLogs(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as MealLog)));
          },
          (error) => handleFirestoreError(error, 'list', logsPath)
        );
      }
      setLoading(false);
    });

    // Listen for community recipes (Public ones)
    const recipesPath = 'recipes';
    const recipesQuery = query(
      collection(db, recipesPath), 
      where('isPublic', '==', true),
      orderBy('createdAt', 'desc'), 
      limit(20)
    );
    
    unsubscribeRecipes = onSnapshot(recipesQuery, 
      (snapshot) => {
        setCommunityRecipes(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Recipe)));
      },
      (error) => handleFirestoreError(error, 'list', recipesPath)
    );

    return () => {
      unsubscribeAuth();
      if (unsubscribeLogs) unsubscribeLogs();
      if (unsubscribeRecipes) unsubscribeRecipes();
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const recipeId = params.get('recipeId');
    if (recipeId) {
      const fetchSharedRecipe = async () => {
        const docRef = doc(db, 'recipes', recipeId);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const recipeData = { id: docSnap.id, ...docSnap.data() } as Recipe;
          // We can reuse the selectedRecipe state from Dashboard/Planner if we move it up,
          // but it's easier to just show a toast or navigate to community.
          // For now, let's just show the recipe in a modal if possible.
          // Actually, let's just navigate to community and filter for it, or simpler:
          showToast(`Viewing shared recipe: ${recipeData.title}`);
          setActiveTab('community');
        }
      };
      fetchSharedRecipe();
    }
  }, [db]);

  const handleSaveProfile = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const formData = new FormData(e.currentTarget);
    const weight = Number(formData.get('weight'));
    const height = Number(formData.get('height'));
    const age = Number(formData.get('age'));
    const activityLevel = formData.get('activityLevel') as any;
    
    // Simple protein calculation: 1.6g to 2.2g per kg based on activity
    const activityMultipliers: any = { sedentary: 1.2, light: 1.4, moderate: 1.6, active: 1.8, very_active: 2.2 };
    const dailyProteinGoal = Math.round(weight * activityMultipliers[activityLevel]);

    const newProfile: UserProfile = {
      uid: user.uid,
      displayName: user.displayName,
      email: user.email,
      weight,
      height,
      age,
      gender: formData.get('gender') as any,
      activityLevel,
      dailyProteinGoal,
      mealTimings: {
        breakfast: formData.get('breakfast') as string,
        lunch: formData.get('lunch') as string,
        dinner: formData.get('dinner') as string,
      },
      dietaryPreference: formData.get('dietaryPreference') as any,
      region: formData.get('region') as any,
    };

    await setDoc(doc(db, 'users', user.uid), newProfile);
    setProfile(newProfile);
    setShowProfileModal(false);
  };

  const handleLogMeal = async (recipe: Recipe) => {
    if (!user) return;
    const log: any = {
      userId: user.uid,
      recipeTitle: recipe.title,
      proteinAmount: recipe.proteinPerServing,
      mealType: recipe.mealType,
      date: format(new Date(), 'yyyy-MM-dd'),
      timestamp: new Date().toISOString(),
    };
    if (recipe.id) log.recipeId = recipe.id;
    
    await addDoc(collection(db, 'users', user.uid, 'mealLogs'), log);
    showToast(`Logged ${recipe.title}! +${recipe.proteinPerServing}g protein`);
  };

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50">
      <motion.div 
        animate={{ rotate: 360 }} 
        transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
      >
        <ChefHat className="w-12 h-12 text-orange-600" />
      </motion.div>
    </div>
  );

  if (!user) return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
      <div className="max-w-md w-full text-center space-y-8">
        <div className="flex justify-center">
          <div className="w-20 h-20 bg-orange-600 rounded-3xl flex items-center justify-center shadow-2xl shadow-orange-200 rotate-6">
            <ChefHat className="w-12 h-12 text-white" />
          </div>
        </div>
        <div className="space-y-2">
          <h1 className="text-4xl font-bold text-slate-900 tracking-tight">MacroChef</h1>
          <p className="text-slate-500 text-lg">Premium protein-focused meal planning for US & Europe.</p>
        </div>
        <Card className="p-8 space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-4 text-left">
              <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center shrink-0">
                <Dumbbell className="w-5 h-5 text-orange-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-900">Protein Optimization</p>
                <p className="text-sm text-slate-500">Scientifically backed intake distribution.</p>
              </div>
            </div>
            <div className="flex items-center gap-4 text-left">
              <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center shrink-0">
                <Flame className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="font-semibold text-slate-900">AI Recipe Architect</p>
                <p className="text-sm text-slate-500">Custom recipes based on local ingredients.</p>
              </div>
            </div>
          </div>
          <Button onClick={loginWithGoogle} className="w-full py-4 text-lg">
            Sign in with Google
          </Button>
        </Card>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-24 lg:pb-0 lg:pl-64">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 w-64 bg-white border-r border-slate-100 flex-col p-6">
        <div className="flex items-center gap-3 mb-12">
          <div className="w-10 h-10 bg-orange-600 rounded-xl flex items-center justify-center shadow-lg shadow-orange-200">
            <ChefHat className="w-6 h-6 text-white" />
          </div>
          <span className="text-xl font-bold tracking-tight">MacroChef</span>
        </div>
        
        <nav className="flex-1 space-y-2">
          <NavButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<LayoutDashboard />} label="Dashboard" />
          <NavButton active={activeTab === 'planner'} onClick={() => setActiveTab('planner')} icon={<Calendar />} label="Meal Planner" />
          <NavButton active={activeTab === 'community'} onClick={() => setActiveTab('community')} icon={<Share2 />} label="Community" />
          <NavButton active={activeTab === 'profile'} onClick={() => setActiveTab('profile')} icon={<UserIcon />} label="Profile" />
        </nav>

        <div className="pt-6 border-t border-slate-100">
          <button onClick={logout} className="flex items-center gap-3 text-slate-500 hover:text-red-600 transition-colors w-full px-4 py-2">
            <LogOut className="w-5 h-5" />
            <span className="font-medium">Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto p-6 lg:p-12">
        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' && <Dashboard profile={profile} mealLogs={mealLogs} onLogMeal={handleLogMeal} />}
          {activeTab === 'planner' && (
            <Planner 
              profile={profile} 
              onLogMeal={handleLogMeal} 
              weekRecipes={plannerRecipes}
              setWeekRecipes={setPlannerRecipes}
              baseIngredients={plannerBaseIngredients}
              setBaseIngredients={setPlannerBaseIngredients}
            />
          )}
          {activeTab === 'community' && <Community recipes={communityRecipes} onLogMeal={handleLogMeal} showToast={showToast} />}
          {activeTab === 'profile' && <Profile profile={profile} onEdit={() => setShowProfileModal(true)} showToast={showToast} />}
        </AnimatePresence>
      </main>

      {/* Bottom Nav (Mobile) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-100 flex justify-around p-4 z-50">
        <MobileNavButton active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} icon={<LayoutDashboard />} />
        <MobileNavButton active={activeTab === 'planner'} onClick={() => setActiveTab('planner')} icon={<Calendar />} />
        <MobileNavButton active={activeTab === 'community'} onClick={() => setActiveTab('community')} icon={<Share2 />} />
        <MobileNavButton active={activeTab === 'profile'} onClick={() => setActiveTab('profile')} icon={<UserIcon />} />
      </nav>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div 
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 50 }}
            className={`fixed bottom-24 lg:bottom-8 right-8 z-[200] px-6 py-3 rounded-2xl shadow-2xl flex items-center gap-3 ${
              toast.type === 'success' ? 'bg-slate-900 text-white' : 'bg-red-600 text-white'
            }`}
          >
            {toast.type === 'success' ? <CheckCircle2 className="w-5 h-5 text-green-400" /> : <AlertCircle className="w-5 h-5" />}
            <span className="font-medium">{toast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Profile Setup Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-6 z-[100]">
          <motion.div 
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-8 shadow-2xl"
          >
            <h2 className="text-2xl font-bold mb-6">Complete Your Profile</h2>
            <form onSubmit={handleSaveProfile} className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Input label="Weight (kg)" name="weight" type="number" required defaultValue={profile?.weight} />
              <Input label="Height (cm)" name="height" type="number" required defaultValue={profile?.height} />
              <Input label="Age" name="age" type="number" required defaultValue={profile?.age} />
              <Select label="Gender" name="gender" defaultValue={profile?.gender || 'male'} options={[
                { value: 'male', label: 'Male' },
                { value: 'female', label: 'Female' },
                { value: 'other', label: 'Other' }
              ]} />
              <Select label="Activity Level" name="activityLevel" defaultValue={profile?.activityLevel || 'moderate'} options={[
                { value: 'sedentary', label: 'Sedentary' },
                { value: 'light', label: 'Light' },
                { value: 'moderate', label: 'Moderate' },
                { value: 'active', label: 'Active' },
                { value: 'very_active', label: 'Very Active' }
              ]} />
              <Select label="Region" name="region" defaultValue={profile?.region || 'US'} options={[
                { value: 'US', label: 'United States' },
                { value: 'Europe', label: 'Europe' }
              ]} />
              <Select label="Dietary Preference" name="dietaryPreference" defaultValue={profile?.dietaryPreference || 'none'} options={[
                { value: 'none', label: 'No Preference' },
                { value: 'vegetarian', label: 'Vegetarian' },
                { value: 'vegan', label: 'Vegan' },
                { value: 'keto', label: 'Keto' },
                { value: 'mediterranean', label: 'Mediterranean' }
              ]} />
              <div className="md:col-span-2 grid grid-cols-3 gap-4">
                <Input label="Breakfast Time" name="breakfast" type="time" defaultValue={profile?.mealTimings.breakfast || '08:00'} />
                <Input label="Lunch Time" name="lunch" type="time" defaultValue={profile?.mealTimings.lunch || '13:00'} />
                <Input label="Dinner Time" name="dinner" type="time" defaultValue={profile?.mealTimings.dinner || '19:00'} />
              </div>
              <div className="md:col-span-2 pt-4">
                <Button className="w-full py-3">Save Profile & Calculate Goals</Button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}

// --- Sub-views ---

function Dashboard({ profile, mealLogs, onLogMeal }: any) {
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [baseIngredient, setBaseIngredient] = useState('');
  const [lastMealType, setLastMealType] = useState<string | null>(null);

  const todayLogs = mealLogs.filter((l: any) => l.date === format(new Date(), 'yyyy-MM-dd'));
  const currentProtein = todayLogs.reduce((acc: number, l: any) => acc + l.proteinAmount, 0);
  const goal = profile?.dailyProteinGoal || 1;
  const progress = Math.min(100, (currentProtein / goal) * 100);
  const remaining = Math.max(0, goal - currentProtein);
  const isGoalReached = currentProtein >= goal;

  const handleGenerate = async (mealType: string) => {
    if (!profile) return;
    setIsGenerating(true);
    setLastMealType(mealType);
    try {
      const goal = profile.dailyProteinGoal;
      let proteinPerMeal = Math.floor(goal / 3);
      if (mealType === 'dinner') {
        proteinPerMeal = goal - (Math.floor(goal / 3) * 2);
      }
      
      const r = await generateRecipe(mealType, proteinPerMeal, profile.dietaryPreference, profile.region, baseIngredient);
      setRecipe(r);
    } catch (e) {
      console.error(e);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRefresh = () => {
    if (lastMealType) handleGenerate(lastMealType);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Welcome back, {profile?.displayName?.split(' ')[0]}</h1>
          <p className="text-slate-500">Here's your protein progress for today.</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative">
            <Input 
              placeholder="Base ingredient (e.g. Salmon)" 
              value={baseIngredient}
              onChange={(e: any) => setBaseIngredient(e.target.value)}
              className="pr-10 text-sm"
            />
            {baseIngredient && (
              <button 
                onClick={() => setBaseIngredient('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <Plus className="w-4 h-4 rotate-45" />
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <Button 
              onClick={() => handleGenerate('breakfast')} 
              variant={lastMealType === 'breakfast' ? 'primary' : 'secondary'} 
              className="text-[10px] sm:text-xs whitespace-nowrap px-3"
            >
              Breakfast
            </Button>
            <Button 
              onClick={() => handleGenerate('lunch')} 
              variant={lastMealType === 'lunch' ? 'primary' : 'secondary'} 
              className="text-[10px] sm:text-xs whitespace-nowrap px-3"
            >
              Lunch
            </Button>
            <Button 
              onClick={() => handleGenerate('dinner')} 
              variant={lastMealType === 'dinner' ? 'primary' : 'secondary'} 
              className="text-[10px] sm:text-xs whitespace-nowrap px-3"
            >
              Dinner
            </Button>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="md:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="font-bold text-lg">Protein Intake</h3>
              <p className="text-xs text-slate-500">Daily target based on your {profile?.activityLevel.replace('_', ' ')} lifestyle</p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black text-slate-900">{currentProtein}</span>
              <span className="text-slate-400 font-bold ml-1">/ {goal}g</span>
            </div>
          </div>
          
          <div className="relative h-6 bg-slate-100 rounded-full overflow-hidden mb-6 shadow-inner">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${progress}%` }}
              className={`h-full transition-all duration-500 ${isGoalReached ? 'bg-green-500' : 'bg-gradient-to-r from-orange-500 to-orange-600'}`}
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className={`text-[10px] font-black uppercase tracking-widest ${progress > 55 ? 'text-white' : 'text-slate-400'}`}>
                {Math.round(progress)}% Complete
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <p className="text-[10px] text-slate-400 uppercase font-bold mb-1">Breakfast</p>
              <p className="font-bold text-slate-900">{todayLogs.find((l: any) => l.mealType === 'breakfast')?.proteinAmount || 0}g</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <p className="text-[10px] text-slate-400 uppercase font-bold mb-1">Lunch</p>
              <p className="font-bold text-slate-900">{todayLogs.find((l: any) => l.mealType === 'lunch')?.proteinAmount || 0}g</p>
            </div>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
              <p className="text-[10px] text-slate-400 uppercase font-bold mb-1">Dinner</p>
              <p className="font-bold text-slate-900">{todayLogs.find((l: any) => l.mealType === 'dinner')?.proteinAmount || 0}g</p>
            </div>
            <div className={`p-3 rounded-xl border flex flex-col justify-center ${isGoalReached ? 'bg-green-50 border-green-100' : 'bg-orange-50 border-orange-100'}`}>
              <p className={`text-[10px] uppercase font-bold mb-1 ${isGoalReached ? 'text-green-600' : 'text-orange-600'}`}>
                {isGoalReached ? 'Surplus' : 'Remaining'}
              </p>
              <p className={`font-bold ${isGoalReached ? 'text-green-700' : 'text-orange-700'}`}>
                {isGoalReached ? `+${currentProtein - goal}` : remaining}g
              </p>
            </div>
          </div>

          {isGoalReached && (
            <motion.div 
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-6 p-3 bg-green-500 text-white rounded-xl flex items-center gap-3"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <p className="text-sm font-bold">Goal Reached! You've hit your protein target for today.</p>
            </motion.div>
          )}
        </Card>

        <Card className="bg-orange-600 text-white border-none shadow-orange-200">
          <div className="flex items-center gap-2 mb-4">
            <AlertCircle className="w-5 h-5 text-white" />
            <h3 className="font-bold text-white">Meal Alert</h3>
          </div>
          <p className="text-white font-medium text-sm mb-4">Next meal: Lunch at {profile?.mealTimings.lunch}</p>
          <Button variant="secondary" className="w-full bg-white/10 border-white/20 text-white hover:bg-white/20">
            Set Reminder
          </Button>
        </Card>
      </div>

      {isGenerating && (
        <Card className="flex flex-col items-center justify-center py-12 space-y-4">
          <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: "linear" }}>
            <ChefHat className="w-12 h-12 text-orange-600" />
          </motion.div>
          <p className="text-slate-500 font-medium italic">Macro Chef is crafting your recipe...</p>
        </Card>
      )}

      {recipe && !isGenerating && (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
          <RecipeCard 
            recipe={recipe} 
            onLog={() => { onLogMeal(recipe); setRecipe(null); }} 
            onDismiss={() => setRecipe(null)} 
            onRefresh={handleRefresh}
          />
        </motion.div>
      )}

      <div className="space-y-4">
        <h3 className="font-bold text-xl">Recent Logs</h3>
        <div className="space-y-3">
          {todayLogs.length === 0 ? (
            <p className="text-slate-400 text-center py-8">No meals logged today yet.</p>
          ) : (
            todayLogs.map((log: any) => (
              <div key={log.id} className="flex items-center justify-between p-4 bg-white rounded-xl border border-slate-100">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center">
                    <CheckCircle2 className="w-5 h-5 text-green-600" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-900">{log.recipeTitle}</p>
                    <p className="text-xs text-slate-500 uppercase font-bold tracking-wider">{log.mealType}</p>
                  </div>
                </div>
                <span className="font-bold text-slate-900">+{log.proteinAmount}g</span>
              </div>
            ))
          )}
        </div>
      </div>
    </motion.div>
  );
}

function RecipeCard({ recipe, onLog, onDismiss, onRefresh }: any) {
  return (
    <Card className="relative overflow-hidden border-2 border-orange-100">
      <button onClick={onDismiss} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 z-10">
        <Plus className="w-6 h-6 rotate-45" />
      </button>
      <div className="flex flex-col md:flex-row gap-8">
        <div className="flex-1 space-y-6">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-1 bg-orange-100 text-orange-600 text-[10px] font-bold uppercase rounded-md">
                {recipe.mealType}
              </span>
              <span className="px-2 py-1 bg-blue-100 text-blue-600 text-[10px] font-bold uppercase rounded-md">
                {recipe.region}
              </span>
            </div>
            <h2 className="text-2xl font-bold text-slate-900">{recipe.title}</h2>
            <p className="text-slate-500 mt-2">{recipe.description}</p>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="text-center p-3 bg-slate-50 rounded-xl">
              <Dumbbell className="w-4 h-4 mx-auto mb-1 text-orange-600" />
              <p className="text-[10px] text-slate-500 uppercase font-bold">Protein</p>
              <p className="font-bold">{recipe.proteinPerServing}g</p>
            </div>
            <div className="text-center p-3 bg-slate-50 rounded-xl">
              <Flame className="w-4 h-4 mx-auto mb-1 text-red-600" />
              <p className="text-[10px] text-slate-500 uppercase font-bold">Calories</p>
              <p className="font-bold">{recipe.calories}</p>
            </div>
            <div className="text-center p-3 bg-slate-50 rounded-xl">
              <Clock className="w-4 h-4 mx-auto mb-1 text-blue-600" />
              <p className="text-[10px] text-slate-500 uppercase font-bold">Time</p>
              <p className="font-bold">{recipe.prepTime}m</p>
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-bold text-slate-900">Ingredients</h4>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {recipe.ingredients.map((ing: any, i: number) => (
                <li key={i} className="flex items-center gap-2 text-sm text-slate-600">
                  <div className="w-1.5 h-1.5 rounded-full bg-orange-400" />
                  <span className="font-medium">{ing.amount}</span> {ing.name}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex-1 space-y-4">
          <h4 className="font-bold text-slate-900">Instructions</h4>
          <ol className="space-y-3">
            {recipe.instructions.map((step: string, i: number) => (
              <li key={i} className="flex gap-3 text-sm text-slate-600">
                <span className="font-bold text-orange-600">{i + 1}.</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <div className="pt-6 flex gap-3">
            <Button onClick={onLog} className="flex-1 py-3">Log to Today's Goal</Button>
            {onRefresh && (
              <Button onClick={onRefresh} variant="secondary" className="px-4" title="Generate different recipe">
                <RotateCw className="w-5 h-5" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

function Planner({ profile, onLogMeal, weekRecipes, setWeekRecipes, baseIngredients, setBaseIngredients }: any) {
  const [isGenerating, setIsGenerating] = useState(false);
  const [refreshingMeals, setRefreshingMeals] = useState<string[]>([]);
  const [selectedRecipe, setSelectedRecipe] = useState<Recipe | null>(null);
  const startDate = new Date(); // Start from today

  const updateBaseIngredient = (date: string, mealType: string, value: string) => {
    setBaseIngredients((prev: any) => ({
      ...prev,
      [date]: {
        ...(prev[date] || {}),
        [mealType]: value
      }
    }));
  };

  const generateWeek = async () => {
    if (!profile) return;
    setIsGenerating(true);
    const newWeek: any = { ...weekRecipes };
    const mealTypes = ['breakfast', 'lunch', 'dinner'];
    const goal = profile.dailyProteinGoal;
    
    const pBreakfast = Math.floor(goal / 3);
    const pLunch = Math.floor(goal / 3);
    const pDinner = goal - (pBreakfast + pLunch);
    const proteinMap: any = { breakfast: pBreakfast, lunch: pLunch, dinner: pDinner };

    try {
      for (let i = 0; i < 3; i++) {
        const date = format(addDays(startDate, i), 'yyyy-MM-dd');
        newWeek[date] = [];
        for (const type of mealTypes) {
          const baseIng = baseIngredients[date]?.[type] || '';
          const r = await generateRecipe(type, proteinMap[type], profile.dietaryPreference, profile.region, baseIng);
          newWeek[date].push(r);
        }
      }
      setWeekRecipes(newWeek);
    } catch (e) {
      console.error(e);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRefreshMeal = async (date: string, mealType: string) => {
    if (!profile) return;
    const mealKey = `${date}-${mealType}`;
    if (refreshingMeals.includes(mealKey)) return;

    setRefreshingMeals(prev => [...prev, mealKey]);
    const goal = profile.dailyProteinGoal;
    const pBreakfast = Math.floor(goal / 3);
    const pLunch = Math.floor(goal / 3);
    const pDinner = goal - (pBreakfast + pLunch);
    const proteinMap: any = { breakfast: pBreakfast, lunch: pLunch, dinner: pDinner };
    
    const baseIng = baseIngredients[date]?.[mealType] || '';
    
    try {
      const r = await generateRecipe(mealType, proteinMap[mealType], profile.dietaryPreference, profile.region, baseIng);
      setWeekRecipes((prev: any) => {
        const dayRecipes = [...(prev[date] || [])];
        const index = dayRecipes.findIndex(m => m.mealType === mealType);
        if (index !== -1) {
          dayRecipes[index] = r;
        } else {
          dayRecipes.push(r);
        }
        return { ...prev, [date]: dayRecipes };
      });
    } catch (e) {
      console.error(e);
    } finally {
      setRefreshingMeals(prev => prev.filter(k => k !== mealKey));
    }
  };

  const isLoggable = (dateStr: string, mealType: string) => {
    const today = format(new Date(), 'yyyy-MM-dd');
    if (dateStr > today) return false;
    if (dateStr < today) return true;
    
    const now = new Date();
    const currentTime = format(now, 'HH:mm');
    const mealTime = profile?.mealTimings[mealType] || '00:00';
    return currentTime >= mealTime;
  };

  return (
    <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} className="space-y-8">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Weekly Planner</h1>
          <p className="text-slate-500">Plan your high-protein week ahead.</p>
        </div>
        <Button onClick={generateWeek} disabled={isGenerating} className="whitespace-nowrap">
          {isGenerating ? 'Architecting...' : 'Generate 3-Day Plan'}
        </Button>
      </header>

      <div className="space-y-8">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const date = addDays(startDate, i);
          const dateStr = format(date, 'yyyy-MM-dd');
          const recipes = weekRecipes[dateStr] || [];
          const mealTypes = ['breakfast', 'lunch', 'dinner'];

          return (
            <div key={i} className="space-y-4">
              <div className="flex items-center gap-4">
                <div className="text-center min-w-[60px]">
                  <p className="text-xs font-bold text-slate-400 uppercase">{format(date, 'EEE')}</p>
                  <p className="text-2xl font-bold text-slate-900">{format(date, 'dd')}</p>
                </div>
                <div className="h-px flex-1 bg-slate-100" />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {mealTypes.map((type) => {
                  const r = recipes.find((recipe: Recipe) => recipe.mealType === type);
                  return (
                    <div key={type} className="space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <span className="text-[10px] font-bold uppercase text-slate-400">{type}</span>
                        {!r && (
                          <input 
                            type="text"
                            placeholder="Base ingredient..."
                            className="text-[10px] border-none bg-slate-50 rounded-lg focus:ring-1 focus:ring-orange-200 px-2 py-1 text-right w-32"
                            value={baseIngredients[dateStr]?.[type] || ''}
                            onChange={(e) => updateBaseIngredient(dateStr, type, e.target.value)}
                          />
                        )}
                      </div>
                      {r ? (
                        <Card className="p-4 hover:border-orange-200 transition-colors group relative">
                          <div className="flex justify-between items-start mb-2">
                            <span className="text-xs font-bold">{r.proteinPerServing}g</span>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRefreshMeal(dateStr, type);
                              }}
                              className={`text-slate-300 hover:text-orange-600 transition-colors p-1 ${refreshingMeals.includes(`${dateStr}-${type}`) ? 'animate-spin text-orange-600' : ''}`}
                              title="Refresh recipe"
                              disabled={refreshingMeals.includes(`${dateStr}-${type}`)}
                            >
                              <RotateCw className="w-4 h-4" />
                            </button>
                          </div>
                          <h4 
                            onClick={() => setSelectedRecipe(r)}
                            className="font-bold text-slate-900 group-hover:text-orange-600 transition-colors text-sm line-clamp-1 cursor-pointer"
                          >
                            {r.title}
                          </h4>
                          <div className="mt-4 flex gap-2">
                            <Button 
                              onClick={() => onLogMeal(r)} 
                              variant="ghost" 
                              className="w-full text-[10px] py-1"
                              disabled={!isLoggable(dateStr, type)}
                            >
                              Log
                            </Button>
                          </div>
                        </Card>
                      ) : (
                        <div className="h-24 border-2 border-dashed border-slate-100 rounded-2xl flex flex-col items-center justify-center text-slate-400">
                          <Plus className="w-5 h-5 opacity-20" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <AnimatePresence>
        {selectedRecipe && (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-6 z-[100]">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} 
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-4xl max-h-[90vh] overflow-y-auto"
            >
              <RecipeCard 
                recipe={selectedRecipe} 
                onLog={() => { onLogMeal(selectedRecipe); setSelectedRecipe(null); }} 
                onDismiss={() => setSelectedRecipe(null)} 
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function Community({ recipes, onLogMeal, showToast }: any) {
  const [showShareModal, setShowShareModal] = useState(false);
  const [sharingRecipe, setSharingRecipe] = useState<Recipe | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredRecipes = recipes.filter((r: Recipe) => {
    const query = searchQuery.toLowerCase();
    return (
      r.title.toLowerCase().includes(query) ||
      r.ingredients.some(ing => ing.name.toLowerCase().includes(query))
    );
  });

  const handleShare = (recipe: Recipe) => {
    setSharingRecipe(recipe);
  };

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-8">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Community Hub</h1>
          <p className="text-slate-500">Discover and share high-protein creations.</p>
        </div>
        <div className="flex flex-1 max-w-md gap-3">
          <div className="relative flex-1">
            <Input 
              placeholder="Search by ingredient..." 
              value={searchQuery}
              onChange={(e: any) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          </div>
          <Button onClick={() => setShowShareModal(true)} className="whitespace-nowrap">
            <Plus className="w-5 h-5" /> Share
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {filteredRecipes.length > 0 ? (
          filteredRecipes.map((r: Recipe) => (
            <Card key={r.id} className="group hover:shadow-xl transition-all duration-300">
            <div className="flex justify-between items-start mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                  <UserIcon className="w-4 h-4 text-slate-400" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">{r.authorName}</p>
                  <p className="text-[10px] text-slate-500">{format(new Date(r.createdAt), 'MMM d, yyyy')}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => handleShare(r)}
                  className="p-2 hover:bg-slate-100 rounded-full text-slate-400 hover:text-orange-600 transition-colors"
                  title="Share recipe"
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <span className="px-2 py-1 bg-orange-50 text-orange-600 text-[10px] font-bold uppercase rounded">
                  {r.proteinPerServing}g Protein
                </span>
              </div>
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2 group-hover:text-orange-600 transition-colors">{r.title}</h3>
            <p className="text-slate-500 text-sm line-clamp-2 mb-6">{r.description}</p>
            <div className="flex items-center justify-between pt-4 border-t border-slate-50">
              <div className="flex gap-4 text-xs font-bold text-slate-400">
                <span className="flex items-center gap-1"><Flame className="w-3 h-3" /> {r.calories} cal</span>
                <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {r.prepTime}m</span>
              </div>
              <Button onClick={() => onLogMeal(r)} variant="ghost" className="text-xs">
                Log Meal <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </Card>
        ))
        ) : (
          <div className="md:col-span-2 py-20 text-center bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200">
            <p className="text-slate-400 font-medium">No recipes found matching your search.</p>
          </div>
        )}
      </div>

      {showShareModal && (
        <ShareRecipeModal onClose={() => setShowShareModal(false)} />
      )}

      <AnimatePresence>
        {sharingRecipe && (
          <SocialShareModal 
            recipe={sharingRecipe} 
            onClose={() => setSharingRecipe(null)} 
            showToast={showToast}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function SocialShareModal({ recipe, onClose, showToast }: any) {
  const shareUrl = `${window.location.origin}?recipeId=${recipe.id}`;
  const shareText = `Check out this high-protein recipe: ${recipe.title} (${recipe.proteinPerServing}g protein!) #MacroChef`;

  const copyToClipboard = () => {
    navigator.clipboard.writeText(shareUrl);
    showToast('Link copied to clipboard!');
  };

  const shareTwitter = () => {
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`, '_blank');
  };

  const shareFacebook = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, '_blank');
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-6 z-[110]">
      <motion.div 
        initial={{ scale: 0.9, opacity: 0 }} 
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        className="bg-white rounded-3xl w-full max-w-sm p-8 shadow-2xl"
      >
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-slate-900">Share Recipe</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <Plus className="w-6 h-6 rotate-45" />
          </button>
        </div>

        <div className="space-y-4">
          <p className="text-sm text-slate-500 mb-6">Share "{recipe.title}" with your friends and community.</p>
          
          <div className="grid grid-cols-2 gap-4">
            <button 
              onClick={shareTwitter}
              className="flex flex-col items-center justify-center p-4 bg-slate-50 rounded-2xl hover:bg-blue-50 hover:text-blue-600 transition-all group"
            >
              <Twitter className="w-6 h-6 mb-2 text-slate-400 group-hover:text-blue-500" />
              <span className="text-xs font-bold">Twitter</span>
            </button>
            <button 
              onClick={shareFacebook}
              className="flex flex-col items-center justify-center p-4 bg-slate-50 rounded-2xl hover:bg-indigo-50 hover:text-indigo-600 transition-all group"
            >
              <Facebook className="w-6 h-6 mb-2 text-slate-400 group-hover:text-indigo-600" />
              <span className="text-xs font-bold">Facebook</span>
            </button>
          </div>

          <div className="pt-4">
            <label className="text-[10px] font-bold uppercase text-slate-400 mb-2 block">Direct Link</label>
            <div className="flex gap-2">
              <div className="flex-1 bg-slate-50 px-4 py-2 rounded-xl text-xs text-slate-500 truncate border border-slate-100">
                {shareUrl}
              </div>
              <button 
                onClick={copyToClipboard}
                className="p-2 bg-orange-600 text-white rounded-xl hover:bg-orange-700 transition-colors"
                title="Copy Link"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="mt-8">
          <Button onClick={onClose} variant="secondary" className="w-full">Done</Button>
        </div>
      </motion.div>
    </div>
  );
}

function ShareRecipeModal({ onClose }: any) {
  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const recipe: any = {
      title: formData.get('title') as string,
      description: formData.get('description') as string,
      proteinPerServing: Number(formData.get('protein')),
      calories: Number(formData.get('calories')),
      prepTime: Number(formData.get('prepTime')),
      mealType: formData.get('mealType') as any,
      ingredients: [], // Simplified for demo
      instructions: [formData.get('instructions') as string],
      authorId: auth.currentUser?.uid || 'anonymous',
      authorName: auth.currentUser?.displayName || 'Anonymous',
      isPublic: true,
      region: 'US', // Default
      createdAt: new Date().toISOString(),
    };
    await addDoc(collection(db, 'recipes'), recipe);
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-6 z-[100]">
      <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="bg-white rounded-3xl w-full max-w-lg p-8">
        <h2 className="text-2xl font-bold mb-6">Share Your Recipe</h2>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input label="Recipe Title" name="title" required />
          <Input label="Description" name="description" required />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Protein (g)" name="protein" type="number" required />
            <Input label="Calories" name="calories" type="number" required />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input label="Prep Time (m)" name="prepTime" type="number" required />
            <Select label="Meal Type" name="mealType" options={[
              { value: 'breakfast', label: 'Breakfast' },
              { value: 'lunch', label: 'Lunch' },
              { value: 'dinner', label: 'Dinner' },
              { value: 'snack', label: 'Snack' }
            ]} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Instructions</label>
            <textarea name="instructions" className="w-full px-4 py-2 rounded-xl border border-slate-200 h-32 outline-none focus:ring-2 focus:ring-orange-500" required />
          </div>
          <div className="flex gap-3 pt-4">
            <Button onClick={onClose} variant="ghost" className="flex-1">Cancel</Button>
            <Button type="submit" className="flex-1">Share Recipe</Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}

function Profile({ profile, onEdit, showToast }: any) {
  const [feedback, setFeedback] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedback) return;
    setIsSubmitting(true);
    await addDoc(collection(db, 'feedback'), {
      userId: auth.currentUser?.uid,
      message: feedback,
      type: 'feedback',
      timestamp: new Date().toISOString()
    });
    setFeedback('');
    setIsSubmitting(false);
    showToast('Thank you for your feedback!');
  };

  return (
    <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="space-y-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Your Profile</h1>
          <p className="text-slate-500">Manage your goals and preferences.</p>
        </div>
        <Button onClick={onEdit} variant="secondary">Edit Profile</Button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="space-y-6">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <Dumbbell className="w-5 h-5 text-orange-600" /> Physical Stats
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-slate-500 uppercase font-bold">Weight</p>
              <p className="text-xl font-bold">{profile?.weight} kg</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 uppercase font-bold">Height</p>
              <p className="text-xl font-bold">{profile?.height} cm</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 uppercase font-bold">Age</p>
              <p className="text-xl font-bold">{profile?.age} yrs</p>
            </div>
            <div>
              <p className="text-xs text-slate-500 uppercase font-bold">Activity</p>
              <p className="text-xl font-bold capitalize">{profile?.activityLevel.replace('_', ' ')}</p>
            </div>
          </div>
        </Card>

        <Card className="space-y-6">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <Clock className="w-5 h-5 text-blue-600" /> Meal Timings
          </h3>
          <div className="space-y-3">
            <div className="flex justify-between items-center p-3 bg-slate-50 rounded-xl">
              <span className="font-medium">Breakfast</span>
              <span className="font-bold">{profile?.mealTimings.breakfast}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-slate-50 rounded-xl">
              <span className="font-medium">Lunch</span>
              <span className="font-bold">{profile?.mealTimings.lunch}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-slate-50 rounded-xl">
              <span className="font-medium">Dinner</span>
              <span className="font-bold">{profile?.mealTimings.dinner}</span>
            </div>
          </div>
        </Card>

        <Card className="md:col-span-2 space-y-6">
          <h3 className="font-bold text-lg flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-purple-600" /> Feedback & Support
          </h3>
          <form onSubmit={handleFeedback} className="space-y-4">
            <textarea 
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Report a bug or suggest a feature..."
              className="w-full px-4 py-3 rounded-2xl border border-slate-200 h-32 outline-none focus:ring-2 focus:ring-orange-500 transition-all"
            />
            <Button type="submit" disabled={isSubmitting} className="w-full md:w-auto px-8">
              {isSubmitting ? 'Sending...' : 'Send Feedback'}
            </Button>
          </form>
        </Card>
      </div>
    </motion.div>
  );
}

// --- Helpers ---

function NavButton({ active, onClick, icon, label }: any) {
  return (
    <button 
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all ${
        active ? 'bg-orange-50 text-orange-600' : 'text-slate-500 hover:bg-slate-50'
      }`}
    >
      {React.cloneElement(icon, { className: 'w-5 h-5' })}
      <span>{label}</span>
    </button>
  );
}

function MobileNavButton({ active, onClick, icon }: any) {
  return (
    <button 
      onClick={onClick}
      className={`p-3 rounded-2xl transition-all ${
        active ? 'bg-orange-600 text-white shadow-lg shadow-orange-200' : 'text-slate-400'
      }`}
    >
      {React.cloneElement(icon, { className: 'w-6 h-6' })}
    </button>
  );
}
