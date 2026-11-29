"""Curated practice content and starter roadmap stages."""

ASSESSMENT_TOPICS = ("technical", "aptitude", "logical-reasoning", "programming-fundamentals")
DIFFICULTIES = ("easy", "medium", "hard")

# Each entry contains a question, four choices, the correct index, and an explanation.
ASSESSMENTS = {
    "technical": (
        ("Which HTTP method retrieves a resource?", ["POST", "GET", "PATCH", "DELETE"], 1, "GET requests retrieve a representation of the selected resource."),
        ("Which HTTP status indicates a resource was created?", ["204", "400", "201", "301"], 2, "201 Created confirms that the request resulted in a new resource."),
        ("A query filters by user_id and orders results by created_at. Which index best matches that access pattern?", ["created_at only", "created_at, user_id", "user_id, created_at", "status only"], 2, "The leading user_id key locates one user's records. The second key supports ordering within that range."),
        ("Which SQL clause filters grouped aggregates?", ["WHERE", "ORDER BY", "JOIN", "HAVING"], 3, "HAVING applies after grouping and can reference aggregate expressions."),
        ("Two transactions read different rows then each updates the other based on the old values. Which isolation level is intended to prevent write skew?", ["Read uncommitted", "Read committed", "Serializable", "Autocommit"], 2, "Serializable execution rejects histories that cannot be ordered as if transactions ran one at a time."),
        ("Why should an idempotency key be bound to a request payload?", ["To compress it", "To detect reuse for a different operation", "To encrypt replies", "To reduce database row size"], 1, "A repeated key with a different payload is a conflict. Returning the earlier operation could hide an unintended write."),
    ),
    "aptitude": (
        ("What is 15% of 240?", ["24", "30", "36", "48"], 2, "Multiply 240 by 0.15 to get 36."),
        ("Three pens cost 45. What do five cost at the same rate?", ["60", "75", "85", "90"], 1, "The unit price is 15, so five cost 75."),
        ("A price rises by 25% and then falls by 20%. What is the net change?", ["-5%", "0%", "+5%", "+10%"], 1, "1.25 × 0.8 equals 1, so the original price is restored."),
        ("A travels 60 km at 30 km/h and returns at 60 km/h. What is the average speed?", ["40 km/h", "45 km/h", "50 km/h", "55 km/h"], 0, "Total distance is 120 km and both legs take 3 hours combined."),
        ("Two fair dice are rolled. Given at least one is a six, what is the chance both are sixes?", ["1/6", "1/11", "1/12", "1/36"], 1, "Eleven ordered outcomes contain a six. Only one contains two sixes."),
        ("One tap fills a tank in 8 hours, another in 12. A drain empties it in 24. How long do all three take to fill it?", ["4 hours", "5 hours", "6 hours", "8 hours"], 2, "The net hourly rate is 1/8 + 1/12 − 1/24 = 1/6 of the tank."),
    ),
    "logical-reasoning": (
        ("Which number follows 2, 4, 8, 16?", ["18", "20", "24", "32"], 3, "Each term is twice its predecessor."),
        ("All roses are flowers. Some flowers are red. What must follow?", ["All roses are red", "Some roses are red", "All roses are flowers", "No roses are red"], 2, "The premises give no information about whether the red flowers include roses."),
        ("A must occur before C. B must occur after C. Which order is valid?", ["C A B", "A B C", "A C B", "B A C"], 2, "Both rules require A before C before B."),
        ("If it rains the path gets wet. The path is dry. What follows?", ["It rained", "It did not rain", "It will rain", "It depends on the season"], 1, "The contrapositive is valid. A dry path rules out rain under the stated implication."),
        ("Exactly one of A and B is true. B implies C, and C is false. Which follows?", ["A is true", "Both are true", "Both are false", "B is true"], 0, "B would make C true, so B is false and the exclusive condition makes A true."),
        ("Four tasks W, X, Y, Z run once. W precedes X, Y precedes Z, and X precedes Z. How many valid orders exist?", ["2", "3", "4", "6"], 1, "Z must be last. Insert Y before, between, or after the ordered pair W and X."),
    ),
    "programming-fundamentals": (
        ("Which structure removes the item most recently added?", ["Queue", "Stack", "Set", "Map"], 1, "A stack follows last-in, first-out order."),
        ("For a zero-indexed array of length 5, what is the final valid index?", ["3", "4", "5", "6"], 1, "Valid indices run from 0 through length minus one."),
        ("What is the time complexity of binary search on a sorted array with random access?", ["O(1)", "O(log n)", "O(n)", "O(n log n)"], 1, "Each comparison discards about half of the remaining elements."),
        ("Which technique finds a shortest path by edge count in an unweighted graph?", ["Depth-first search", "Binary search", "Breadth-first search", "Selection sort"], 2, "Breadth-first search visits vertices in increasing distance from the source."),
        ("What is the tight worst-case bound of T(n) = 2T(n/2) + n?", ["Θ(n)", "Θ(log n)", "Θ(n log n)", "Θ(n²)"], 2, "Each recursion level does linear total work across logarithmically many levels."),
        ("What invariant lets Dijkstra finalize the smallest tentative distance?", ["No cycles", "Equal edge weights", "Every edge has nonnegative weight", "Every vertex has degree 2"], 2, "A path through an unprocessed vertex cannot get cheaper via a negative edge when all weights are nonnegative."),
    ),
}

CODING_LANGUAGES = ("Python", "Java", "C", "C++", "JavaScript")
CODING_PROBLEMS = {
    problem_id: dict(id=problem_id, title=title, difficulty=difficulty, topic=topic, description=description,
                     samples=[{"input": sample_in, "expected_output": sample_out}], hint=hint, explanation=explanation, complexity=complexity)
    for problem_id, title, difficulty, topic, description, sample_in, sample_out, hint, explanation, complexity in (
        ("pair-sum", "Pair sum", "easy", "Arrays", "Return true if two distinct array elements add to the target.", "[2, 7, 11], target = 9", "true", "Look for the target minus each value.", "Scan once and check a set of previously seen values before inserting the current value.", "O(n) expected time and O(n) space."),
        ("valid-brackets", "Balanced brackets", "easy", "Stacks", "Given a string of brackets, determine whether every opening bracket closes in the correct order.", "([{}])", "true", "Track the most recent opening bracket.", "Push opening brackets and pop on their matching closures. The final stack must be empty.", "O(n) time and O(n) space."),
        ("merge-intervals", "Merge intervals", "medium", "Sorting", "Merge all overlapping closed intervals and return them sorted by start.", "[[1,3],[2,6],[8,10]]", "[[1,6],[8,10]]", "Process intervals in increasing start order.", "Sort by start then compare each interval with the last merged interval, extending or appending as needed.", "O(n log n) time and O(n) result space."),
        ("island-count", "Island count", "medium", "Graphs", "Count connected groups of 1s in a binary grid using horizontal and vertical adjacency.", "[[1,1,0],[0,0,1]]", "2", "A discovered land cell starts a traversal of its full island.", "Scan the grid. On each unvisited land cell, increment the count and flood-fill its component.", "O(rows × columns) time and worst-case space."),
        ("window-cover", "Minimum cover window", "hard", "Sliding window", "Return the shortest substring containing all target characters, including duplicates. Break ties by earliest position and return an empty string if impossible.", 'source = "ADOBECODEBANC", target = "ABC"', '"BANC"', "Expand until all required counts are met, then shrink.", "Maintain target and current counts and the number of satisfied characters. Shrink only after covering the target.", "O(n + m) time and O(k) space for distinct characters."),
        ("word-ladder", "Shortest word ladder", "hard", "Graphs", "Return the number of words in a shortest chain from start to target. Each step changes one letter and uses a word from the given list. Return 0 when unreachable.", 'hit, cog, [hot,dot,dog,lot,log,cog]', "5", "Each valid mutation is an edge of equal cost.", "Use breadth-first search over one-letter substitutions. Mark words visited on enqueue.", "For a fixed alphabet, O(n × L²) time when constructing and hashing length-L candidate strings."),
    )
}

# Stage tuples contain a topic, estimated hours and a practical deliverable.
ROADMAPS = {
    "Full Stack Developer": (("Web and JavaScript", 20, "Build an accessible responsive user interface"), ("HTTP and relational data", 24, "Build and test a CRUD API"), ("Deployment and integration", 18, "Ship a personal application with migrations and a recovery guide")),
    "Frontend Developer": (("Semantic HTML and CSS", 16, "Rebuild a responsive form with keyboard support"), ("JavaScript and state", 22, "Create a filterable client-side application"), ("React and performance", 24, "Publish a component portfolio with browser tests")),
    "Backend Developer": (("HTTP and API design", 16, "Implement a documented API"), ("SQL and transactions", 22, "Model a tracker and test concurrent updates"), ("Security and observability", 24, "Add authentication, logs and service health checks")),
    "Java Developer": (("Java and collections", 20, "Build a command-line inventory"), ("Testing and persistence", 20, "Persist inventory data and add unit tests"), ("Java services", 24, "Build a tested REST service for your inventory")),
    "Python Developer": (("Python fundamentals", 18, "Build a log summarizer"), ("Typing and tests", 16, "Package and test a reusable module"), ("Python API development", 24, "Create an authenticated service with data validation")),
    "Software Engineer": (("Data structures and algorithms", 24, "Implement and benchmark search algorithms"), ("Software design and testing", 22, "Refactor and test an existing project"), ("System design", 24, "Document and build a service with a clear API contract")),
    "Data Analyst": (("Spreadsheet and SQL fundamentals", 18, "Clean and join two public datasets"), ("Exploratory analysis", 20, "Analyze missingness and outliers in a dataset"), ("Visualization and communication", 20, "Publish a reproducible report answering a business question")),
    "Data Scientist": (("Python and probability", 24, "Simulate a sampling distribution"), ("Modeling and validation", 28, "Compare baseline and tuned models on holdout data"), ("Experiment design", 22, "Publish an analysis with uncertainty and reproducible splits")),
    "AI/ML Engineer": (("Python and ML fundamentals", 24, "Train a baseline and document the evaluation"), ("Training and serving", 28, "Serve a model behind a validated API"), ("Monitoring and iteration", 24, "Build a reproducible inference and drift-monitoring project")),
    "DevOps Engineer": (("Linux, networking and Git", 22, "Automate local service setup with scripts"), ("Continuous integration", 24, "Create a pipeline with quality gates"), ("Reliability and recovery", 24, "Build and exercise a backup and rollback runbook")),
}


ROADMAP_RESOURCES = {
    "Full Stack Developer": (("MDN web development curriculum", "https://developer.mozilla.org/en-US/docs/Learn_web_development"), ("PostgreSQL tutorial", "https://www.postgresql.org/docs/current/tutorial.html")),
    "Frontend Developer": (("MDN web development curriculum", "https://developer.mozilla.org/en-US/docs/Learn_web_development"),),
    "Backend Developer": (("PostgreSQL tutorial", "https://www.postgresql.org/docs/current/tutorial.html"),),
    "Java Developer": (("Dev.java tutorials", "https://dev.java/learn/"),),
    "Python Developer": (("Python tutorial", "https://docs.python.org/3/tutorial/"),),
    "Software Engineer": (("Pro Git", "https://git-scm.com/book/en/v2"), ("Python tutorial", "https://docs.python.org/3/tutorial/")),
    "Data Analyst": (("pandas getting started", "https://pandas.pydata.org/docs/getting_started/index.html"), ("PostgreSQL tutorial", "https://www.postgresql.org/docs/current/tutorial.html")),
    "Data Scientist": (("pandas getting started", "https://pandas.pydata.org/docs/getting_started/index.html"), ("scikit-learn getting started", "https://scikit-learn.org/stable/getting_started.html")),
    "AI/ML Engineer": (("scikit-learn getting started", "https://scikit-learn.org/stable/getting_started.html"),),
    "DevOps Engineer": (("Pro Git", "https://git-scm.com/book/en/v2"), ("GitHub Actions documentation", "https://docs.github.com/en/actions")),
}
